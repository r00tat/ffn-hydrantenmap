import 'server-only';
import { guestCanWrite } from '../../common/firecallGuest';
import { shareLinkStatus } from '../../common/firecallShareLink';
import { memberGroupIds, type GroupRoles } from '../../common/permissions';
import type { WidgetType } from '../../common/widgetPush';
import type { Firecall } from '../../components/firebase/firestore';
import { firestore } from '../firebase/admin';

export const WIDGET_DEVICE_COLLECTION_ID = 'widgetDevice';

export interface WidgetDevice {
  installationId: string;
  uid: string;
  token: string;
  firecallId: string;
  widgets: WidgetType[];
  platform: 'android';
  updatedAt: string;
}

export interface WidgetAccess {
  allowed: boolean;
  canWrite: boolean;
}

/**
 * Darf der Benutzer den Einsatz (noch) sehen und bearbeiten? Dieselben Regeln wie
 * `userAuthorized` in `app/auth.ts`, nur ohne Sitzung: Der Versand läuft ohne
 * Anfrage des Benutzers.
 */
export async function widgetAccessFor(
  uid: string,
  firecall: Pick<Firecall, 'group'> & { id: string },
): Promise<WidgetAccess> {
  const snap = await firestore.collection('user').doc(uid).get();
  const user = snap.data() as
    | {
        authorized?: boolean;
        groupRoles?: GroupRoles;
        firecall?: string;
        firecallWrite?: boolean;
        firecallExpiresAt?: number;
      }
    | undefined;
  if (!user || !user.authorized) return { allowed: false, canWrite: false };
  if (firecall.group && memberGroupIds({ groupRoles: user.groupRoles }).includes(firecall.group)) {
    return { allowed: true, canWrite: true };
  }
  if (user.firecall !== firecall.id) return { allowed: false, canWrite: false };
  const active =
    shareLinkStatus({ expiresAt: user.firecallExpiresAt, disabled: false }, Date.now()) ===
    'active';
  if (!active) return { allowed: false, canWrite: false };
  return { allowed: true, canWrite: guestCanWrite(user) };
}

export async function devicesFor(firecallId: string, type: WidgetType): Promise<WidgetDevice[]> {
  const snap = await firestore
    .collection(WIDGET_DEVICE_COLLECTION_ID)
    .where('firecallId', '==', firecallId)
    .where('widgets', 'array-contains', type)
    .get();
  return snap.docs.map((d) => ({ ...(d.data() as WidgetDevice), installationId: d.id }));
}

/**
 * Löscht eine Registrierung nur, wenn sie noch so aussieht wie beim Versand.
 * Zwischen Versand und Löschen kann sich das Gerät mit neuem Token oder anderem
 * Konto neu angemeldet haben — diese Registrierung darf nicht verloren gehen.
 * Gibt zurück, ob gelöscht wurde.
 */
export async function deleteDeviceIf(
  installationId: string,
  predicate: (device: Partial<WidgetDevice>) => boolean,
): Promise<boolean> {
  const ref = firestore.collection(WIDGET_DEVICE_COLLECTION_ID).doc(installationId);
  return firestore.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return false;
    if (!predicate((snap.data() ?? {}) as Partial<WidgetDevice>)) return false;
    tx.delete(ref);
    return true;
  });
}
