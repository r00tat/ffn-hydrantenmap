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
import { deleteDeviceIf, devicesFor, widgetAccessFor, type WidgetDevice } from './widgetDevices';

const STALE_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

/** Höchstzahl der Tokens je `sendEachForMulticast`. */
const MULTICAST_LIMIT = 500;

/** FCM-Daten dürfen 4096 Bytes nicht übersteigen; darüber warnen wir vorher. */
const PAYLOAD_WARN_BYTES = WIDGET_PUSH_MAX_BYTES;

function chunk<T>(list: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < list.length; i += size) chunks.push(list.slice(i, i + size));
  return chunks;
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
): Promise<void> {
  try {
    const devices = await devicesFor(firecallId, type);
    if (devices.length === 0) return;
    const fcSnap = await firestore.collection(FIRECALL_COLLECTION_ID).doc(firecallId).get();
    const firecall = fcSnap.data() as Firecall | undefined;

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
      // Nur löschen, wenn noch derselbe Benutzer für diesen Einsatz registriert
      // ist — ein anderes Konto auf demselben Gerät behält seine Anmeldung.
      await Promise.all(
        groups.revoked.map((device) =>
          deleteDeviceIf(
            device.installationId,
            (d) => d.uid === device.uid && d.firecallId === firecallId,
          ),
        ),
      );
    }
  } catch (err) {
    console.error(`Widget-Versand ${type} für ${firecallId} fehlgeschlagen`, err);
  }
}
