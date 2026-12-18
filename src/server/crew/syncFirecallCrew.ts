import 'server-only';

import { firecallAlarmIds, type Firecall } from '../../components/firebase/firestore';
import { fetchBlaulichtSmsAlarmsCached } from '../blaulichtsms/alarmCache';
import { loadHiddenRecipients } from '../blaulichtsms/fetchAlarms';
import { syncCrewFromAlarms } from './syncCrewFromAlarms';

/**
 * Holt die Zusagen der Alarme eines Einsatzes aus BlaulichtSMS und übernimmt
 * sie in seine Besatzung — für Monitor (`monitorCrewSync`) und die Kette des
 * Zusagen-Widgets (`zusagenTicks`). Die Abfrage hält `alarmCache` zusammen:
 * höchstens eine je Gruppe in 5 s, egal wie viele Aufrufer.
 *
 * Die Namensliste räumt Tablets auch ab, wenn BlaulichtSMS den Alarm nicht
 * mehr liefert (nur aktuelle Alarme) — dann ohne neue Zusagen. Alle Alarme
 * der Gruppe gehen als Quelle für fehlende Qualifikationen mit.
 *
 * @returns die Zahl der Schreibvorgänge
 */
export async function syncFirecallCrewFromBlaulichtSms(
  firecallId: string,
  firecall: Firecall,
  editor: string,
): Promise<number> {
  const groupId = firecall.group;
  const ids = firecallAlarmIds(firecall);
  if (!groupId || ids.length === 0) return 0;
  const [allAlarms, hiddenNames] = await Promise.all([
    fetchBlaulichtSmsAlarmsCached(groupId),
    loadHiddenRecipients(groupId),
  ]);
  const alarms = allAlarms.filter((a) => ids.includes(a.alarmId));
  if (allAlarms.length === 0 && hiddenNames.length === 0) return 0;
  return syncCrewFromAlarms(firecallId, alarms, editor, hiddenNames, allAlarms);
}
