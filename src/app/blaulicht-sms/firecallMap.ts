export type FirecallMap = Record<string, { id: string; name: string }>;

/**
 * Trägt einen gerade angelegten oder ergänzten Einsatz bei allen seinen
 * Alarmen ein. Der Einsatz-Dialog verknüpft die zugehörigen Alarme mit
 * (docs/blaulicht-sms.md); trüge die Seite nur den auslösenden Alarm ein,
 * böten die Karten der anderen weiter „Einsatz anlegen“ an.
 */
export function linkFirecallToAlarms(
  prev: FirecallMap,
  firecall: { id?: string; name: string; blaulichtSmsAlarmIds?: string[] },
  triggeringAlarmId: string,
): FirecallMap {
  const alarmIds = firecall.blaulichtSmsAlarmIds?.length
    ? firecall.blaulichtSmsAlarmIds
    : [triggeringAlarmId];
  const next = { ...prev };
  for (const alarmId of alarmIds) {
    next[alarmId] = { id: firecall.id ?? '', name: firecall.name };
  }
  return next;
}
