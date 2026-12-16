/**
 * Wie oft die Zusagen aus BlaulichtSMS nachgeladen werden — von der
 * Fahrzeugeinteilung und vom Monitor (docs/einteilung-vorschlag.md, „Wie oft
 * die Zusagen kommen"). Kurz nach dem Alarm sagen die meisten zu, dann zählt
 * jede Sekunde; danach ändert sich selten etwas.
 */
export const ALARM_REFRESH_FAST_MS = 10_000;
export const ALARM_REFRESH_SLOW_MS = 30_000;
/** So lange nach dem Alarm gilt der schnelle Takt. */
export const ALARM_REFRESH_FAST_WINDOW_MS = 10 * 60_000;

/** Abstand bis zum nächsten Nachladen; `alarmTime` ist die Zeit des Einsatzes. */
export function alarmRefreshMs(alarmTime: string | undefined, now: number): number {
  const start = alarmTime ? Date.parse(alarmTime) : NaN;
  if (Number.isNaN(start)) return ALARM_REFRESH_SLOW_MS;
  return now - start < ALARM_REFRESH_FAST_WINDOW_MS
    ? ALARM_REFRESH_FAST_MS
    : ALARM_REFRESH_SLOW_MS;
}
