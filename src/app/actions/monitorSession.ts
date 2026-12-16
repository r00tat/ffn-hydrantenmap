'use server';
import 'server-only';

import {
  monitorRouteForToken,
  openMonitorSessionForToken,
  type MonitorRoute,
  type MonitorSessionResult,
} from '../../server/monitor/monitorSession';
import { syncMonitorCrewForToken } from '../../server/monitor/monitorCrewSync';

/**
 * Sitzung eines Monitors hinter `/monitor/<token>`.
 *
 * Bewusst **ohne** NextAuth-Guard: Die Seite läuft im iframe des
 * BlaulichtSMS-Dashboards, wo der Browser unser Sitzungs-Cookie nicht
 * mitschickt. Der Token im Link ist der Ausweis; was er freigibt, ist der
 * Lesezugang eines Einsatz-Gasts auf den aktuellen Einsatz seiner Gruppe
 * (docs/monitor-einbindung.md).
 */
export async function openMonitorSession(
  token: string,
  wantToken: boolean,
): Promise<MonitorSessionResult> {
  return openMonitorSessionForToken(token, Date.now(), wantToken);
}

/** Anfahrt zum Einsatz, für den der Monitor freigeschaltet ist. */
export async function getMonitorRoute(
  token: string,
): Promise<MonitorRoute | undefined> {
  return monitorRouteForToken(token);
}

/**
 * Übernimmt die Zusagen aus BlaulichtSMS in die Besatzung des Einsatzes, den
 * der Monitor zeigt. Gleicht je Einsatz höchstens alle 5 Sekunden ab, egal
 * wie viele Monitore fragen.
 */
export async function syncMonitorCrew(token: string): Promise<void> {
  await syncMonitorCrewForToken(token, Date.now());
}
