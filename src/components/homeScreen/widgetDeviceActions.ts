'use server';

import { actionUserRequired, userAuthorized } from '../../app/auth';
import { isWidgetType } from '../../common/widgetPush';
import { firestore } from '../../server/firebase/admin';
import { WIDGET_DEVICE_COLLECTION_ID } from '../../server/widgets/widgetDevices';

export interface WidgetDeviceRegistration {
  installationId: string;
  token: string;
  /**
   * Der in der App gewählte Einsatz für das Atemschutz-Widget. Leer beim
   * Abmelden (`widgets` leer) und wenn nur das Zusagen-Widget liegt — das
   * hängt an den Gruppen.
   */
  firecallId: string;
  widgets: string[];
  /** Missing in calls of a page that was loaded before the iOS app existed. */
  platform?: string;
}

/** FCM-Tokens sind deutlich kürzer; die Grenze hält nur Müll aus Firestore. */
const MAX_TOKEN_LENGTH = 4096;
const MAX_INSTALLATION_ID_LENGTH = 128;

function isSafeId(value: unknown, maxLength: number): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.length <= maxLength &&
    !value.includes('/') &&
    value !== '.' &&
    value !== '..'
  );
}

function invalid(): never {
  throw new Error('invalid registration');
}

/**
 * Meldet das Gerät für die Widget-Nachrichten an (docs/startbildschirm.md,
 * „Natives FCM und Registrierung"). Eine Registrierung je App-Installation,
 * weil sich mehrere Tablets ein Konto teilen können. Ohne Widgets meldet der
 * Aufruf ab — dann braucht es weder Einsatz noch Token.
 *
 * Das Atemschutz-Widget hängt am gewählten Einsatz (`firecallId`, geprüft mit
 * `userAuthorized`), das Zusagen-Widget an den Gruppen des Benutzers: `groups`
 * setzt der Server aus der Sitzung, nie das Gerät.
 */
export async function registerWidgetDevice(reg: WidgetDeviceRegistration): Promise<void> {
  const id = typeof reg?.installationId === 'string' ? reg.installationId.trim() : '';
  if (!isSafeId(id, MAX_INSTALLATION_ID_LENGTH)) invalid();
  const token = typeof reg.token === 'string' ? reg.token : '';
  if (token.length > MAX_TOKEN_LENGTH) invalid();
  const widgets = (Array.isArray(reg.widgets) ? reg.widgets : []).filter(isWidgetType);
  const withFirecall = widgets.includes('atemschutz');
  if (widgets.length > 0 && !token.trim()) invalid();
  if (withFirecall && !isSafeId(reg.firecallId, 1500)) invalid();

  const session = await actionUserRequired();
  const uid = session.user.id;
  if (!uid) throw new Error('user id missing');

  const ref = firestore.collection(WIDGET_DEVICE_COLLECTION_ID).doc(id);
  if (widgets.length === 0) {
    // Nur die eigene Registrierung abmelden; fremde bleiben unberührt.
    const existing = await ref.get();
    if (existing.exists && existing.data()?.uid === uid) {
      await ref.delete();
    }
    return;
  }
  if (withFirecall) await userAuthorized(session, reg.firecallId);
  await ref.set({
    uid,
    token,
    firecallId: withFirecall ? reg.firecallId : '',
    widgets,
    ...(widgets.includes('zusagen') ? { groups: [...(session.user.groups ?? [])] } : {}),
    platform: reg.platform === 'ios' ? 'ios' : 'android',
    updatedAt: new Date().toISOString(),
  });
}
