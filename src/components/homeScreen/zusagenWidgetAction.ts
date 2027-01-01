'use client';

import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef } from 'react';
import {
  applyAssignmentChanges,
  planAssign,
  planSetVehicle,
  type AssignmentWrite,
} from '../../common/crew/crewWrites';
import {
  CREW_FUNKTIONEN_DOC_ID,
  findCrewFunktion,
  resolveCrewFunktionen,
  type CrewFunktionDef,
} from '../../common/crewFunktionen';
import {
  EINTEILUNG_DOC_ID,
  sanitizeEinteilungRules,
} from '../../common/crewProposal/einteilungRules';
import type { CrewProposal } from '../../common/crewProposal/proposeCrew';
import { proposeStaffedCrew } from '../../common/crewProposal/vehiclePlan';
import { FAHRTENBUCH_PERSON_COLLECTION_ID, type FahrtenbuchPerson } from '../../common/fahrtenbuch';
import { GROUP_CONFIG_COLLECTION_ID } from '../../common/groupStammdaten';
import type { WidgetActionRequest } from '../../common/widgetAction';
import { zusagenProposalInput, zusagenVehicles } from '../../common/zusagenWidget';
import useFirebaseLogin from '../../hooks/useFirebaseLogin';
import { isOffline } from '../../lib/connectivity';
import { firestore } from '../firebase/firebase';
import {
  FIRECALL_COLLECTION_ID,
  FIRECALL_CREW_COLLECTION_ID,
  FIRECALL_ITEMS_COLLECTION_ID,
  GROUP_COLLECTION_ID,
  type CrewAssignment,
  type Firecall,
  type Fzg,
} from '../firebase/firestore';
import type { WidgetActionOutcome } from './WidgetActionRunner';
import { pushZusagenWidget } from './zusagenWidgetActions';

/** So lange wartet ein Auftrag auf die Anmeldung beim Kaltstart über den Rückfall. */
export const LOGIN_WAIT_MS = 10_000;
const LOGIN_POLL_MS = 100;
/**
 * So lange wartet ein Auftrag online auf die Bestätigung seines
 * Schreibvorgangs, bevor er den Versand an die Widgets anstößt. Der Server
 * liest die Besatzung selbst; ginge der Versand früher hinaus, bekämen die
 * Widgets den alten Stand mit einem neueren Zeitstempel — und der gewinnt am
 * Gerät. Danach entfällt der Versand, der nächste Takt holt ihn nach.
 */
export const SERVER_ACK_WAIT_MS = 10_000;
/** Offene Positionen in der Meldung des Vorschlags, danach „+n". */
const OPEN_SLOTS_SHOWN = 3;

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

/** Wartet höchstens `ms` auf die Bestätigung; danach `'timeout'`. */
async function waitForAck(confirmed: Promise<boolean>, ms: number): Promise<boolean | 'timeout'> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => resolve('timeout'), ms);
  });
  try {
    return await Promise.race([confirmed, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function loadCrewFunktionen(groupId: string): Promise<CrewFunktionDef[]> {
  const snap = await getDoc(
    doc(firestore, GROUP_COLLECTION_ID, groupId, GROUP_CONFIG_COLLECTION_ID, CREW_FUNKTIONEN_DOC_ID),
  );
  return resolveCrewFunktionen(snap.data());
}

/**
 * Führt Aufträge des Zusagen-Widgets aus (docs/startbildschirm.md,
 * „Zusagen-Widget"): Person einteilen, Fahrzeug per Liste besetzen, Vorschlag
 * und Aktualisieren.
 *
 * Anders als beim Atemschutz-Widget nennt der Auftrag seinen Einsatz selbst
 * (den jüngsten Alarm), und der muss nicht der in der App gewählte sein. Der
 * Handler liest deshalb Besatzung, Fahrzeuge und Regeln dieses Einsatzes
 * einmal (offline aus dem lokalen Cache) und schreibt über dieselben Wege wie
 * die Einteilung (`crewWrites.ts`, `proposeStaffedCrew`).
 *
 * Geprüft wird: Der Einsatz gehört zu einer Gruppe des Benutzers (Gäste sehen
 * das Widget nicht), Person und Fahrzeug gibt es, und für den Vorschlag sind
 * Regeln hinterlegt. Die Firestore-Regeln prüfen ohnehin. Danach geht der
 * neue Stand an alle Zusagen-Widgets der Gruppe (`pushZusagenWidget`) — erst
 * wenn der Server den Schreibvorgang bestätigt hat (höchstens
 * `SERVER_ACK_WAIT_MS`), offline gar nicht; dann schreibt die offene App das
 * eigene Widget.
 */
export default function useZusagenWidgetAction() {
  const t = useTranslations('widgetAction');
  const login = useFirebaseLogin();

  // Über einen Ref statt als Abhängigkeit: Der Runner hält den Handler, und ein
  // Auftrag, der auf die Anmeldung wartet, soll den Stand danach sehen.
  const latest = useRef({ login, t });
  useEffect(() => {
    latest.current = { login, t };
  });

  return useCallback(async (request: WidgetActionRequest): Promise<WidgetActionOutcome> => {
    for (
      let waited = 0;
      !latest.current.login.hasFirebaseUser && waited < LOGIN_WAIT_MS;
      waited += LOGIN_POLL_MS
    ) {
      await sleep(LOGIN_POLL_MS);
    }
    const { login: user, t: tw } = latest.current;
    const firecallId = request.firecallId;
    const v = request.values;

    const fcSnap = await getDoc(doc(firestore, FIRECALL_COLLECTION_ID, firecallId));
    const firecall = fcSnap.exists() ? (fcSnap.data() as Firecall) : undefined;
    if (!firecall || firecall.deleted === true) throw new Error(tw('zusagen.noFirecall'));
    const groupId = firecall.group;
    if (!groupId || !(user.groups ?? []).includes(groupId)) {
      throw new Error(tw('zusagen.notMember'));
    }
    if (!user.isAuthorized) throw new Error(tw('zusagen.readOnly'));

    const push = async (): Promise<void> => {
      try {
        await pushZusagenWidget(firecallId);
      } catch (err) {
        console.warn('Zusagen-Widget: Versand nach dem Auftrag fehlgeschlagen', err);
      }
    };

    if (request.action === 'refresh') {
      if (isOffline()) throw new Error(tw('zusagen.offline'));
      await push();
      return { label: tw('zusagen.refresh'), message: tw('zusagen.refreshed') };
    }

    const fcRef = doc(firestore, FIRECALL_COLLECTION_ID, firecallId);
    const [crewSnap, vehicleSnap] = await Promise.all([
      getDocs(collection(fcRef, FIRECALL_CREW_COLLECTION_ID)),
      getDocs(query(collection(fcRef, FIRECALL_ITEMS_COLLECTION_ID), where('type', '==', 'vehicle'))),
    ]);
    const crew: CrewAssignment[] = crewSnap.docs.map((d) => ({
      ...(d.data() as CrewAssignment),
      id: d.id,
    }));
    const rawVehicles: Fzg[] = vehicleSnap.docs.map((d) => ({ ...(d.data() as Fzg), id: d.id }));
    const vehicles = zusagenVehicles(rawVehicles, firecall.dispatchOrder);
    const editor = user.email || '';

    let label: string;
    let summary: string | undefined;
    let writes: AssignmentWrite[];

    switch (request.action) {
      case 'assign': {
        const person = crew.find((c) => c.id === request.targetId);
        if (!person) throw new Error(tw('zusagen.personNotFound'));
        if (v.vehicleId === undefined) throw new Error(tw('invalid'));
        const vehicle = v.vehicleId ? vehicles.find((x) => x.id === v.vehicleId) : undefined;
        if (v.vehicleId && !vehicle) throw new Error(tw('zusagen.vehicleNotFound'));
        if (vehicle && v.funktion) {
          const funktionen = await loadCrewFunktionen(groupId);
          if (!funktionen.some((f) => f.id === v.funktion)) {
            throw new Error(tw('zusagen.funktionInvalid'));
          }
        }
        writes = [planAssign(person.id!, vehicle, v.funktion)];
        label = tw('zusagen.assign', { name: person.name });
        break;
      }
      case 'setVehicle': {
        const vehicle = vehicles.find((x) => x.id === request.targetId);
        if (!vehicle) throw new Error(tw('zusagen.vehicleNotFound'));
        writes = planSetVehicle(crew, vehicle, v.personIds ?? [], v.shownIds);
        label = tw('zusagen.setVehicle', { vehicle: vehicle.name });
        break;
      }
      case 'propose': {
        const groupRef = doc(firestore, GROUP_COLLECTION_ID, groupId);
        const [rulesSnap, personSnap, funktionen] = await Promise.all([
          getDoc(doc(groupRef, GROUP_CONFIG_COLLECTION_ID, EINTEILUNG_DOC_ID)),
          getDocs(collection(groupRef, FAHRTENBUCH_PERSON_COLLECTION_ID)),
          loadCrewFunktionen(groupId),
        ]);
        const rules = sanitizeEinteilungRules(rulesSnap.data());
        if (!rules.stages.length) throw new Error(tw('zusagen.noRules'));
        const personal = personSnap.docs
          .map((d) => ({ ...(d.data() as FahrtenbuchPerson), id: d.id }))
          .filter((p) => p.active !== false);
        const input = zusagenProposalInput({
          crew,
          vehicles: rawVehicles,
          personal,
          rules,
          dispatchOrder: firecall.dispatchOrder,
        });
        if (!input?.vehicles.length) throw new Error(tw('zusagen.noVehicles'));
        // Gleichstand per Zufall wie in der Einteilung: Sonst kämen immer
        // dieselben zum Zug.
        const proposal = proposeStaffedCrew({ ...input, random: Math.random });
        writes = proposal.assignments.map((a) => ({
          id: a.personId,
          change: { vehicleId: a.vehicleId, vehicleName: a.vehicleName, funktion: a.funktion },
        }));
        label = tw('zusagen.propose');
        summary = proposalSummary(proposal, writes.length, funktionen, tw);
        break;
      }
      default:
        throw new Error(tw('invalid'));
    }

    const { confirmed } = applyAssignmentChanges(firecallId, crew, writes, editor);
    if (isOffline()) {
      return { label, message: tw('zusagen.offlineSaved', { label: summary ?? label }) };
    }
    const ack = await waitForAck(confirmed, SERVER_ACK_WAIT_MS);
    if (ack === false) throw new Error(tw('zusagen.rejected'));
    if (ack === true) {
      await push();
    } else {
      console.warn('Zusagen-Widget: keine Bestätigung des Servers, Versand entfällt');
    }
    return summary ? { label, message: summary } : { label };
  }, []);
}

type Translate = ReturnType<typeof useTranslations<'widgetAction'>>;

/** „7 eingeteilt, offen: GK am RLF" — die Meldung des Vorschlags im Toast. */
function proposalSummary(
  proposal: CrewProposal,
  count: number,
  funktionen: readonly CrewFunktionDef[],
  tw: Translate,
): string {
  if (count === 0) return tw('zusagen.proposeNothing');
  if (proposal.mode === 'seats') return tw('zusagen.proposeSeats', { count });
  const open = proposal.open.filter((s) => s.kind === 'position');
  if (open.length === 0) return tw('zusagen.proposePositions', { count });
  const shown = open
    .slice(0, OPEN_SLOTS_SHOWN)
    .map((s) =>
      tw('zusagen.openSlot', {
        funktion: findCrewFunktion(funktionen, s.funktion).shortForm,
        vehicle: s.vehicleName,
      }),
    );
  const rest = open.length - shown.length;
  return tw('zusagen.proposeOpen', {
    count,
    open: rest > 0 ? `${shown.join(', ')} +${rest}` : shown.join(', '),
  });
}
