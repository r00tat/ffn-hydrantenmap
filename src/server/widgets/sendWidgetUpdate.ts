import 'server-only';
import { getMessaging } from 'firebase-admin/messaging';
import {
  WIDGET_PUSH_MAX_BYTES,
  type WidgetPushData,
  type WidgetType,
} from '../../common/widgetPush';
import type { Firecall } from '../../components/firebase/firestore';
import { FIRECALL_COLLECTION_ID } from '../../components/firebase/firestore';
import { firestore } from '../firebase/admin';
import {
  deleteDeviceIf,
  devicesFor,
  revokeDeviceWidget,
  widgetAccessFor,
  type WidgetDevice,
} from './widgetDevices';

const STALE_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

/** Höchstzahl der Tokens je `sendEachForMulticast`. */
const MULTICAST_LIMIT = 500;

/** Ab hier warnen wir: Die Bauer der Nutzlast sollen darunter bleiben. */
const PAYLOAD_WARN_BYTES = WIDGET_PUSH_MAX_BYTES;
/**
 * FCM lehnt Daten über 4096 Bytes ab. Eine größere Nachricht geht gar nicht
 * erst hinaus — sie käme ohnehin nicht an, und die Geräte behalten so ihren
 * letzten Stand.
 */
export const FCM_DATA_MAX_BYTES = 4096;

/**
 * Silent push for the iOS app: it wakes the app in the background, which then
 * redraws the widget. Apple requires priority 5 for this type and rejects the
 * message otherwise. iOS limits how many of them are delivered.
 */
const APNS_BACKGROUND = {
  headers: { 'apns-push-type': 'background', 'apns-priority': '5' },
  payload: { aps: { contentAvailable: true } },
};

function chunk<T>(list: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < list.length; i += size) chunks.push(list.slice(i, i + size));
  return chunks;
}

export interface SendWidgetUpdateOptions {
  /**
   * Die Empfänger, wenn sie nicht am Einsatz hängen — das Zusagen-Widget
   * meldet sich je Gruppe an (`devicesForGroup`). Ohne Angabe die Geräte des
   * Einsatzes (`devicesFor`).
   */
  devices?: WidgetDevice[];
  /** Der schon gelesene Einsatz; spart den zweiten Lesezugriff. */
  firecall?: Firecall;
}

/**
 * Schickt einem Widget-Typ den neuen Stand eines Einsatzes an alle registrierten
 * Geräte. Scheitert nie nach außen: Die auslösende Aktion (Druckabfrage, Lauf
 * des Zeitplans) darf am Widget nicht hängen.
 */
export async function sendWidgetUpdate(
  firecallId: string,
  type: WidgetType,
  buildPayload: (canWrite: boolean) => unknown,
  options: SendWidgetUpdateOptions = {},
): Promise<void> {
  try {
    const devices = options.devices ?? (await devicesFor(firecallId, type));
    if (devices.length === 0) return;
    const firecall =
      options.firecall ??
      ((await firestore.collection(FIRECALL_COLLECTION_ID).doc(firecallId).get()).data() as
        | Firecall
        | undefined);

    const groups: Record<'write' | 'read' | 'revoked', WidgetDevice[]> = {
      write: [],
      read: [],
      revoked: [],
    };
    for (const device of devices) {
      const access =
        firecall && firecall.deleted !== true
          ? await widgetAccessFor(device.uid, { id: firecallId, group: firecall.group })
          : { allowed: false, canWrite: false };
      groups[!access.allowed ? 'revoked' : access.canWrite ? 'write' : 'read'].push(device);
    }

    const send = async (list: WidgetDevice[], data: WidgetPushData) => {
      if (list.length === 0) return;
      const bytes = Buffer.byteLength(JSON.stringify(data));
      if (bytes > FCM_DATA_MAX_BYTES) {
        console.warn(
          `Widget-Versand ${type} für ${firecallId}: Nutzlast ${bytes} Bytes über der FCM-Grenze von ${FCM_DATA_MAX_BYTES}, nicht versendet`,
        );
        return;
      }
      if (bytes > PAYLOAD_WARN_BYTES) {
        console.warn(
          `Widget-Versand ${type} für ${firecallId}: Nutzlast ${bytes} Bytes, FCM erlaubt 4096`,
        );
      }
      for (const part of chunk(list, MULTICAST_LIMIT)) {
        const res = await getMessaging().sendEachForMulticast({
          tokens: part.map((d) => d.token),
          data,
          android: { priority: 'high' },
          apns: APNS_BACKGROUND,
        });
        const otherErrors: string[] = [];
        await Promise.all(
          res.responses.map((r, i) => {
            if (r.success) return undefined;
            const code = r.error?.code ?? 'unknown';
            if (!STALE_TOKEN_CODES.has(code)) {
              otherErrors.push(code);
              return undefined;
            }
            // Nur löschen, wenn das Gerät inzwischen keinen neuen Token gemeldet hat.
            const failedToken = part[i].token;
            return deleteDeviceIf(part[i].installationId, (d) => d.token === failedToken);
          }),
        );
        if (otherErrors.length > 0) {
          console.warn(
            `Widget-Versand ${type} für ${firecallId}: ${otherErrors.length} Nachrichten fehlgeschlagen (${[
              ...new Set(otherErrors),
            ].join(', ')})`,
          );
        }
      }
    };

    const base = { type, firecallId, revoked: '' };
    if (groups.write.length > 0) {
      await send(groups.write, { ...base, payload: JSON.stringify(buildPayload(true)) });
    }
    if (groups.read.length > 0) {
      await send(groups.read, { ...base, payload: JSON.stringify(buildPayload(false)) });
    }
    if (groups.revoked.length > 0) {
      await send(groups.revoked, { ...base, payload: '', revoked: '1' });
      // Nur abmelden, wenn noch derselbe Benutzer für diesen Einsatz bzw. diese
      // Gruppe registriert ist — ein anderes Konto auf demselben Gerät behält
      // seine Anmeldung, ein anderes Widget desselben Geräts ebenso.
      await Promise.all(
        groups.revoked.map((device) =>
          revokeDeviceWidget(device.installationId, device.uid, type, {
            firecallId,
            groupId: firecall?.group,
          }),
        ),
      );
    }
  } catch (err) {
    console.error(`Widget-Versand ${type} für ${firecallId} fehlgeschlagen`, err);
  }
}
