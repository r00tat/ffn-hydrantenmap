/**
 * Ausgeblendete Empfänger aus BlaulichtSMS — etwa Tablets, die dort als
 * Empfänger eingetragen sind, aber keine Personen sind
 * (docs/einteilung-vorschlag.md, „Ausgeblendete Empfänger").
 *
 * Gepflegt als Namen in `groupConfig/einteilung.hiddenRecipients`. Der Server
 * markiert beim Laden der Alarme die passenden Empfänger mit `hidden: true`;
 * Besatzung, Einteilung und Monitor übergehen sie, die Alarmübersicht zeigt
 * sie weiter. Verglichen wird über den normalisierten Namen, weil
 * BlaulichtSMS die Empfänger-ID je Alarm vergibt.
 */
import { normalizePersonName } from './fahrtenbuch';

const MAX_ENTRIES = 100;
const MAX_NAME_LENGTH = 200;

/** Namen bereinigen: getrimmt, je Person einmal, alphabetisch. */
export function sanitizeHiddenRecipients(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const byKey = new Map<string, string>();
  for (const raw of value) {
    if (typeof raw !== 'string') continue;
    const name = raw.trim().slice(0, MAX_NAME_LENGTH);
    const key = normalizePersonName(name);
    if (!key || byKey.has(key)) continue;
    byKey.set(key, name);
    if (byKey.size >= MAX_ENTRIES) break;
  }
  return [...byKey.values()].sort((a, b) => a.localeCompare(b, 'de'));
}

/** Ein Alarm, dessen Empfänger `hidden` tragen können. */
export type WithHidden<A extends { recipients: readonly { name: string }[] }> = Omit<
  A,
  'recipients'
> & { recipients: (A['recipients'][number] & { hidden?: boolean })[] };

/**
 * Markiert die Empfänger, deren Name auf der Liste steht, mit `hidden: true`.
 * Ändert die übergebenen Alarme nicht; ohne Liste kommen sie unverändert zurück.
 */
export function markHiddenRecipients<A extends { recipients: readonly { name: string }[] }>(
  alarms: A[],
  names: readonly string[],
): WithHidden<A>[] {
  const keys = new Set(names.map(normalizePersonName).filter(Boolean));
  if (keys.size === 0) return alarms as unknown as WithHidden<A>[];
  return alarms.map((alarm) => ({
    ...alarm,
    recipients: (alarm.recipients ?? []).map((r) =>
      keys.has(normalizePersonName(r.name)) ? { ...r, hidden: true } : r,
    ),
  }));
}
