import { getWidgetRegistration } from '../../lib/nativeHomeScreen';
import { withTimeout } from '../../lib/withTimeout';
import { registerWidgetDevice } from './widgetDeviceActions';

/** So lange darf das Abmelden des Geräts das Abmelden des Benutzers aufhalten. */
export const SIGN_OUT_UNREGISTER_TIMEOUT_MS = 2000;

/**
 * Meldet dieses Gerät vor dem Abmelden des Benutzers von den Widget-Nachrichten
 * ab (docs/startbildschirm.md, „Natives FCM und Registrierung"). Muss vor dem
 * Ende der Sitzung laufen, weil die Server Action sie braucht. Nach Kräften:
 * Fehler und Zeitüberschreitung halten das Abmelden nicht auf. Die
 * Registrierung bleibt dann stehen, bis sich auf dem Gerät wieder jemand
 * anmeldet (überschreibt sie) oder FCM den Token verwirft.
 */
export async function unregisterWidgetDeviceBeforeSignOut(): Promise<void> {
  try {
    await withTimeout(
      (async () => {
        const registration = await getWidgetRegistration();
        if (!registration?.installationId) return;
        await registerWidgetDevice({
          installationId: registration.installationId,
          token: registration.token,
          firecallId: '',
          widgets: [],
        });
      })(),
      SIGN_OUT_UNREGISTER_TIMEOUT_MS,
      'widget device unregister',
    );
  } catch (error) {
    console.warn('Widget-Abmeldung beim Logout fehlgeschlagen', error);
  }
}
