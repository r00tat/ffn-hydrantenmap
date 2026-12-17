import 'server-only';

import { FieldValue } from 'firebase-admin/firestore';
import { setCustomClaimsForUser } from '../../app/api/users/[uid]/updateUser';
import type { Group } from '../../app/groups/groupTypes';
import type { CrewFunktionDef } from '../../common/crewFunktionen';
import type { CrewDisplayRules } from '../../common/crewProposal/crewDisplay';
import type { LatLngPosition } from '../../common/geo';
import { computeRouteLegsGeometry } from '../../components/actions/maps/routes';
import {
  Firecall,
  FIRECALL_COLLECTION_ID,
  GROUP_COLLECTION_ID,
  USER_COLLECTION_ID,
} from '../../components/firebase/firestore';
import { stitchRoutedPositions } from '../../components/FirecallItems/elements/connection/routedPath';
import { defaultPosition } from '../../hooks/constants';
import { loadCrewDisplayRules } from '../groups/crewDisplayStore';
import { loadCrewFunktionen } from '../groups/crewFunktionenStore';
import {
  MONITOR_LINK_COLLECTION_ID,
  MonitorConfig,
  MonitorLinkDoc,
  MonitorMapOverlay,
  MonitorRouteCache,
  normalizeMonitorLinkConfig,
  pickCurrentFirecall,
} from '../../common/monitorLink';
import { mintFirebaseCustomToken } from '../auth/mintCustomToken';
import { userSessionCache } from '../auth/userSessionCache';
import { firestore } from '../firebase/admin';

/** Form der Tokens aus `generateShareToken` (24 Byte base64url). */
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32}$/;

/**
 * Wie lange der Einsatz-Zugang des Monitors gilt. Der Monitor fragt alle
 * halbe Minute nach und verlängert ihn dabei; fällt er aus, endet der Zugang
 * von selbst.
 */
export const MONITOR_GRANT_MS = 2 * 60 * 60 * 1000;
/** Ab dieser Restlaufzeit wird der Zugang verlängert. */
const MONITOR_GRANT_RENEW_MS = 60 * 60 * 1000;
/** `lastSeenAt` höchstens so oft schreiben. */
const LAST_SEEN_INTERVAL_MS = 5 * 60 * 1000;
/** So viele Einsätze der Gruppe werden für die Auswahl gelesen. */
const RECENT_FIRECALLS = 10;

export function isMonitorToken(token: unknown): token is string {
  return typeof token === 'string' && TOKEN_PATTERN.test(token);
}

/**
 * Ob ein Monitor-Link eine Ebene zeigt, deren Daten über eine Server Action
 * kommen (Stromausfälle, Pegelstände, Verkehrsmeldungen). Diese Actions
 * verlangen sonst eine NextAuth-Sitzung, die der Monitor im iframe nicht hat;
 * der Token ist sein Ausweis — und nur für die Ebenen, die sein Link
 * tatsächlich einblendet.
 */
export async function monitorOverlayAllowed(
  token: unknown,
  overlay: MonitorMapOverlay,
): Promise<boolean> {
  if (!isMonitorToken(token)) return false;
  const link = (
    await firestore.collection(MONITOR_LINK_COLLECTION_ID).doc(token).get()
  ).data() as MonitorLinkDoc | undefined;
  if (!link || link.disabled) return false;
  return normalizeMonitorLinkConfig(link.config).map.overlays.includes(overlay);
}

export type MonitorSessionResult =
  | {
      ok: true;
      name: string;
      groupId: string;
      config: MonitorConfig;
      firecallId?: string;
      /** Standort der Gruppe: Mitte der Ruheansicht und Start der Anfahrt. */
      home: LatLngPosition;
      /** Funktionen der Besatzung der Gruppe (Kürzel, Farben). */
      crewFunktionen: CrewFunktionDef[];
      /** Sitzplätze und ersetzte Funktionen laut Einteilungsregeln. */
      crewDisplay?: CrewDisplayRules;
      monitorUid: string;
      /** Nur wenn angefordert — siehe `wantToken`. */
      firebaseToken?: string;
    }
  | { ok: false; reason: 'notFound' | 'disabled' | 'error' };

interface MonitorLinkState extends MonitorLinkDoc {
  /** Einsatz, für den der Monitor-Benutzer gerade freigeschaltet ist. */
  grantedFirecallId?: string | null;
  grantedUntil?: number;
}

/**
 * Prüft den Link, bestimmt den aktuellen Einsatz der Gruppe und schaltet den
 * Monitor-Benutzer als **Nur-Lese-Gast** genau dieses Einsatzes frei. Damit
 * gelten für den Monitor dieselben Firestore-Regeln wie für einen Gast mit
 * Leselink (docs/monitor-einbindung.md) — es gibt keine eigene Regel und kein
 * Gruppenrecht für ihn.
 *
 * Geschrieben wird nur, wenn sich der Einsatz ändert oder der Zugang bald
 * abläuft; ein Abruf alle 30 Sekunden kostet sonst einen Lesevorgang am Link
 * und eine Abfrage der Einsätze.
 */
export async function openMonitorSessionForToken(
  token: unknown,
  now: number,
  wantToken = true,
): Promise<MonitorSessionResult> {
  if (!isMonitorToken(token)) return { ok: false, reason: 'notFound' };

  const linkRef = firestore.collection(MONITOR_LINK_COLLECTION_ID).doc(token);
  const snapshot = await linkRef.get();
  const link = snapshot.data() as MonitorLinkState | undefined;
  if (!snapshot.exists || !link?.monitorUid || !link.groupId) {
    return { ok: false, reason: 'notFound' };
  }
  if (link.disabled) return { ok: false, reason: 'disabled' };

  const config = normalizeMonitorLinkConfig(link.config);

  try {
    const recent = await firestore
      .collection(FIRECALL_COLLECTION_ID)
      .where('group', '==', link.groupId)
      .orderBy('date', 'desc')
      .limit(RECENT_FIRECALLS)
      .get();
    const current = pickCurrentFirecall(
      recent.docs.map((doc) => ({
        id: doc.id,
        ...(doc.data() as { date?: string; deleted?: boolean }),
      })),
      now,
      config.display.maxAgeHours,
    );
    const firecallId = current?.id;

    const linkUpdate: Record<string, unknown> = {};
    const grantChanged = (link.grantedFirecallId ?? null) !== (firecallId ?? null);
    if (grantChanged || (link.grantedUntil ?? 0) - now < MONITOR_GRANT_RENEW_MS) {
      const grantedUntil = now + MONITOR_GRANT_MS;
      await grantFirecall(link.monitorUid, firecallId, grantedUntil);
      linkUpdate.grantedFirecallId = firecallId ?? null;
      linkUpdate.grantedUntil = grantedUntil;
    }
    if (now - (link.lastSeenAt ?? 0) > LAST_SEEN_INTERVAL_MS) {
      linkUpdate.lastSeenAt = now;
    }
    if (Object.keys(linkUpdate).length > 0) {
      await linkRef.update(linkUpdate);
    }

    const [home, crewFunktionen, crewDisplay] = await Promise.all([
      groupHome(link.groupId),
      loadCrewFunktionen(link.groupId),
      loadCrewDisplayRules(link.groupId),
    ]);

    let firebaseToken: string | undefined;
    if (wantToken) {
      const minted = await mintFirebaseCustomToken(link.monitorUid);
      if (!minted.token) {
        console.error(`monitor ${link.monitorUid}: ${minted.error}`);
        return { ok: false, reason: 'error' };
      }
      firebaseToken = minted.token;
    }

    return {
      ok: true,
      name: link.name,
      groupId: link.groupId,
      config,
      firecallId,
      home: [home.lat, home.lng],
      crewFunktionen,
      crewDisplay,
      monitorUid: link.monitorUid,
      firebaseToken,
    };
  } catch (err) {
    console.error('monitor session failed', err);
    return { ok: false, reason: 'error' };
  }
}

/** Standort der Gruppe (Feuerwehrhaus), wie beim Fahrtenbuch. */
async function groupHome(groupId: string) {
  const group = (
    await firestore.collection(GROUP_COLLECTION_ID).doc(groupId).get()
  ).data() as Group | undefined;
  return group?.standort ?? defaultPosition;
}

/**
 * Schreibt den Einsatz-Zugang an Benutzerdokument und Claims. Ohne Einsatz
 * bleibt der Monitor ein angemeldeter Benutzer ohne Gruppe: Er liest
 * Hydranten und Objekte für die Ruheansicht, aber keinen Einsatz.
 */
async function grantFirecall(
  uid: string,
  firecallId: string | undefined,
  grantedUntil: number,
) {
  await firestore
    .collection(USER_COLLECTION_ID)
    .doc(uid)
    .set(
      {
        authorized: true,
        isAdmin: false,
        groups: ['allUsers'],
        ...(firecallId
          ? {
              firecall: firecallId,
              firecallWrite: false,
              firecallExpiresAt: grantedUntil,
            }
          : {
              firecall: FieldValue.delete(),
              firecallWrite: FieldValue.delete(),
              firecallExpiresAt: FieldValue.delete(),
            }),
      },
      { merge: true },
    );
  await setCustomClaimsForUser(uid, {
    groups: ['allUsers'],
    isAdmin: false,
    authorized: true,
    ...(firecallId
      ? { firecall: firecallId, firecallWrite: false, firecallExpires: grantedUntil }
      : {}),
  });
  userSessionCache.invalidate(uid);
}

export interface MonitorRoute {
  /** Standort der Gruppe, Start der Anfahrt. */
  from: LatLngPosition;
  to: LatLngPosition;
  /** Straßenverlauf; fehlt er, zeichnet der Monitor die Luftlinie. */
  positions?: LatLngPosition[];
}

function samePosition(a: LatLngPosition, b: LatLngPosition) {
  return Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;
}

/**
 * Anfahrt vom Standort der Gruppe zum Einsatz, für den der Monitor gerade
 * freigeschaltet ist. Nur dieser: Ein Link öffnet keinen anderen Einsatz.
 *
 * Die Geometrie liegt am Link (`route`), zusammen mit dem Ziel, für das sie
 * gilt. Jeder Monitor fragt alle 30 Sekunden — ohne Zwischenspeicher wäre das
 * je Bildschirm ein Aufruf der Routes API pro halbe Minute.
 */
export async function monitorRouteForToken(
  token: unknown,
): Promise<MonitorRoute | undefined> {
  if (!isMonitorToken(token)) return undefined;
  const linkRef = firestore.collection(MONITOR_LINK_COLLECTION_ID).doc(token);
  const link = (await linkRef.get()).data() as MonitorLinkState | undefined;
  const firecallId = link?.grantedFirecallId;
  if (!link || link.disabled || !firecallId) return undefined;

  const firecall = (
    await firestore.collection(FIRECALL_COLLECTION_ID).doc(firecallId).get()
  ).data() as Firecall | undefined;
  if (
    !firecall ||
    firecall.group !== link.groupId ||
    typeof firecall.lat !== 'number' ||
    typeof firecall.lng !== 'number'
  ) {
    return undefined;
  }
  const start = await groupHome(link.groupId);
  const from: LatLngPosition = [start.lat, start.lng];
  const to: LatLngPosition = [firecall.lat, firecall.lng];

  const cached = routeFromFirestore(link.route);
  if (
    cached &&
    cached.firecallId === firecallId &&
    samePosition(cached.to, to) &&
    cached.positions.length > 1 &&
    samePosition(cached.positions[0], from)
  ) {
    return { from, to, positions: cached.positions };
  }

  const legs = await computeRouteLegsGeometry(
    [start, { lat: firecall.lat, lng: firecall.lng }],
    'DRIVE',
  );
  if (!legs) return { from, to };
  const positions = stitchRoutedPositions([from, to], legs);
  const route: MonitorRouteCache = { firecallId, to, positions };
  // Firestore kennt keine verschachtelten Arrays — die Punkte gehen als
  // Objekte hinein und kommen beim Lesen wieder als Paare heraus.
  await linkRef.update({ route: routeToFirestore(route) });
  return { from, to, positions };
}

interface StoredRoute {
  firecallId?: string;
  to?: LatLngPosition;
  positions?: { lat: number; lng: number }[];
}

function routeFromFirestore(stored: unknown): MonitorRouteCache | undefined {
  const route = stored as StoredRoute | undefined;
  if (!route?.firecallId || !Array.isArray(route.to) || !Array.isArray(route.positions)) {
    return undefined;
  }
  return {
    firecallId: route.firecallId,
    to: route.to,
    positions: route.positions.map(({ lat, lng }) => [lat, lng] as LatLngPosition),
  };
}

function routeToFirestore(route: MonitorRouteCache) {
  return {
    firecallId: route.firecallId,
    to: route.to,
    positions: route.positions.map(([lat, lng]) => ({ lat, lng })),
  };
}
