import { findPersonForRecipient } from '../fahrtenbuch';
import type { AlarmSample, RecipientQualifications } from './qualificationCatalog';

/**
 * Ein vergangener Einsatz für den Testlauf, so wie der Server ihn liefert: wer
 * in der Einteilung stand (mit den damals gespeicherten Kürzeln) und welche
 * Fahrzeuge im Einsatz waren.
 */
export interface FirecallCrewSample {
  firecallId: string;
  date: string;
  name: string;
  /** Beschreibung, sonst Name — trägt bei Alarm-Einsätzen den LSZ-Text. */
  alarmText?: string;
  position?: { lat: number; lng: number };
  /** BlaulichtSMS-Alarme des Einsatzes — verbindet Alarm und Einsatz im Testlauf. */
  alarmIds?: string[];
  crew: RecipientQualifications[];
  vehicleNames: string[];
}

/** Präfix der Auswahl-ID, damit Einsätze und Alarme nicht kollidieren. */
export const FIRECALL_SAMPLE_PREFIX = 'firecall:';

/**
 * Einsatz + aktueller BlaulichtSMS-Stand: Die Personen kommen aus der
 * Einteilung des Einsatzes, die Kürzel aus den jüngsten Alarmen — über die
 * Empfänger-ID oder den eindeutigen Namen, weil die IDs je Alarm neu sind.
 * Wer dort nicht auftaucht, behält die am Einsatz gespeicherten Kürzel. So
 * rechnet der Testlauf „wer damals kam" mit dem, was die Leute heute können.
 */
export function firecallToSample(
  firecall: FirecallCrewSample,
  recipients: readonly RecipientQualifications[],
): AlarmSample {
  const lookup = recipients.map((r) => ({ ...r, blaulichtSmsRecipientId: r.recipientId }));
  const seen = new Set<string>();
  const participants: RecipientQualifications[] = [];
  for (const person of firecall.crew) {
    const key = person.recipientId || person.name;
    if (seen.has(key)) continue;
    seen.add(key);
    const current = findPersonForRecipient(lookup, person);
    participants.push({
      recipientId: key,
      name: person.name,
      shortForms: current ? current.shortForms : person.shortForms,
    });
  }
  participants.sort((a, b) => a.name.localeCompare(b.name, 'de'));
  return {
    alarmId: `${FIRECALL_SAMPLE_PREFIX}${firecall.firecallId}`,
    alarmDate: firecall.date,
    title: firecall.name,
    alarmText: firecall.alarmText ?? firecall.name,
    ...(firecall.position ? { position: firecall.position } : {}),
    ...(firecall.alarmIds?.length ? { alarmIds: firecall.alarmIds } : {}),
    participants,
    vehicleNames: firecall.vehicleNames,
    source: 'firecall',
  };
}
