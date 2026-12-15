import type { CrewQualification } from '../components/firebase/firestore';

export interface QualificationCount {
  /** Die erste gefundene Qualifikation mit diesem Kürzel, samt Farben. */
  qualification: CrewQualification;
  /** Personen mit dieser Qualifikation. */
  count: number;
}

/**
 * Funktionsübersicht wie im BlaulichtSMS-Dashboard: je Qualifikation (ATS,
 * MA, GK …), wie viele Personen der Mannschaft sie haben. Gezählt wird über
 * das Kürzel, eine Person je Kürzel nur einmal. Sortiert nach der
 * Reihenfolge aus BlaulichtSMS, dann nach dem Kürzel.
 */
export function countQualifications(
  persons: readonly { qualifications?: readonly CrewQualification[] }[],
): QualificationCount[] {
  const byShortForm = new Map<string, QualificationCount>();
  for (const person of persons) {
    const seen = new Set<string>();
    for (const qualification of person.qualifications ?? []) {
      if (seen.has(qualification.shortForm)) continue;
      seen.add(qualification.shortForm);
      const entry = byShortForm.get(qualification.shortForm);
      if (entry) entry.count += 1;
      else byShortForm.set(qualification.shortForm, { qualification, count: 1 });
    }
  }
  return [...byShortForm.values()].sort(
    (a, b) =>
      a.qualification.order - b.qualification.order ||
      a.qualification.shortForm.localeCompare(b.qualification.shortForm, 'de'),
  );
}
