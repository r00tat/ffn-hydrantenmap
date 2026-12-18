import type { CrewAssignment, CrewQualification } from '../../components/firebase/firestore';
import { toQualification, type CrewRecipientFunction } from '../crewMerge';
import { normalizePersonName } from '../fahrtenbuch';

/**
 * Kürzel für Besatzungseinträge, an denen keine gespeichert sind — ältere
 * Einsätze, Alarme, die nicht mehr in der Alarmliste stehen, und von Hand
 * nachgetragene Personen. Quelle ist der aktuelle BlaulichtSMS-Stand: Jeder
 * Alarm trägt alle Empfänger mit ihren Funktionen (wie im Testlauf,
 * `buildQualificationCatalog`). Zugeordnet wird über den Namen, weil die
 * Empfänger-IDs je Alarm neu vergeben werden.
 */

export interface AlarmWithRecipients {
  alarmDate: string;
  recipients?: readonly {
    name: string;
    functions?: readonly CrewRecipientFunction[];
  }[];
}

/**
 * Kürzel je angefragtem Namen, aus dem jüngsten Alarm, in dem die Person
 * vorkommt. Nur Namen mit mindestens einem Kürzel stehen im Ergebnis.
 */
export function qualificationsByName(
  alarms: readonly AlarmWithRecipients[],
  names: readonly string[],
): Record<string, CrewQualification[]> {
  const wanted = new Map<string, string[]>();
  for (const name of names) {
    const key = normalizePersonName(name);
    if (key) wanted.set(key, [...(wanted.get(key) ?? []), name]);
  }

  const result: Record<string, CrewQualification[]> = {};
  const newestFirst = [...alarms].sort((a, b) => b.alarmDate.localeCompare(a.alarmDate));
  const done = new Set<string>();
  for (const alarm of newestFirst) {
    for (const recipient of alarm.recipients ?? []) {
      const key = normalizePersonName(recipient.name);
      if (!wanted.has(key) || done.has(key)) continue;
      done.add(key);
      const qualifications = (recipient.functions ?? [])
        .filter((f) => f.shortForm)
        .map(toQualification)
        .sort((a, b) => a.order - b.order || a.shortForm.localeCompare(b.shortForm));
      if (!qualifications.length) continue;
      for (const name of wanted.get(key)!) result[name] = qualifications;
    }
  }
  return result;
}

/** Ergänzt fehlende Kürzel; Einträge mit gespeicherten bleiben unverändert. */
export function fillMissingQualifications<T extends CrewAssignment>(
  assignments: readonly T[],
  byName: Readonly<Record<string, CrewQualification[]>>,
): T[] {
  return assignments.map((a) =>
    a.qualifications?.length || !byName[a.name] ? a : { ...a, qualifications: byName[a.name] },
  );
}
