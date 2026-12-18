import type { CrewAssignment, CrewQualification } from '../../components/firebase/firestore';
import { findPersonForRecipient, type FahrtenbuchPerson } from '../fahrtenbuch';

/**
 * Qualifikationen, die nur in der Einsatzkarte gepflegt werden — etwa „TEC"
 * für technische Einsätze, die es in BlaulichtSMS für die Personen nicht gibt
 * (docs/einteilung-vorschlag.md, „Eigene Qualifikationen").
 *
 * Sie liegen als Liste von Kürzeln am Personaleintrag (`zusatzQualifikationen`)
 * und zählen in der Einteilung wie eine Qualifikation aus BlaulichtSMS: an der
 * Person, im Filter und im Vorschlag. Verbunden wird wie beim Rang über die
 * BlaulichtSMS-ID oder den eindeutigen Namen (`findPersonForRecipient`).
 */

/** Längstes Kürzel; BlaulichtSMS-Kürzel sind kurz, das hält Unsinn draußen. */
export const APP_QUALIFICATION_MAX_LENGTH = 16;
const MAX_APP_QUALIFICATIONS = 50;

/** Farbe eines Kürzels, das keine BlaulichtSMS-Farbe hat: neutrales Grau. */
export const APP_QUALIFICATION_COLORS = { backgroundColor: '#757575', color: '#ffffff' } as const;

/** Hinter die Kürzel aus BlaulichtSMS sortiert (`order`). */
const APP_QUALIFICATION_ORDER = 10_000;

/** Kürzel aus Firestore oder dem Browser: getrimmt, eindeutig, nicht zu lang. */
export function sanitizeAppQualifications(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const result: string[] = [];
  for (const raw of value) {
    if (typeof raw !== 'string') continue;
    const shortForm = raw.trim();
    if (!shortForm || shortForm.length > APP_QUALIFICATION_MAX_LENGTH) continue;
    if (!result.includes(shortForm)) result.push(shortForm);
    if (result.length >= MAX_APP_QUALIFICATIONS) break;
  }
  return result;
}

/**
 * Alle Kürzel, die im Personalstand in der Einsatzkarte vergeben sind — für
 * die Auswahl in den Regeln und die Spalten der Rangtabelle.
 */
export function appQualificationShortForms(
  persons: readonly Pick<FahrtenbuchPerson, 'zusatzQualifikationen'>[],
): string[] {
  return [
    ...new Set(persons.flatMap((p) => sanitizeAppQualifications(p.zusatzQualifikationen))),
  ].sort((a, b) => a.localeCompare(b, 'de'));
}

/**
 * Die Einträge der Einteilung mit den Kürzeln aus dem Personalstand ergänzt.
 * Hat eine andere Person das Kürzel aus BlaulichtSMS, gelten dessen Name und
 * Farbe; sonst steht das Kürzel grau hinter den übrigen. Einträge ohne
 * Ergänzung bleiben dieselben Objekte.
 */
export function withAppQualifications(
  crew: readonly CrewAssignment[],
  personal: readonly FahrtenbuchPerson[],
): CrewAssignment[] {
  if (!personal.some((p) => p.zusatzQualifikationen?.length)) return [...crew];
  const known = new Map<string, CrewQualification>();
  for (const entry of crew) {
    for (const q of entry.qualifications ?? []) if (!known.has(q.shortForm)) known.set(q.shortForm, q);
  }
  return crew.map((entry) => {
    // Im ganzen Personalstand suchen: Nur so bleibt ein doppelter Name
    // mehrdeutig, statt auf den einen mit Kürzeln zu fallen.
    const person = findPersonForRecipient(personal, {
      recipientId: entry.recipientId,
      name: entry.name,
    });
    const present = new Set((entry.qualifications ?? []).map((q) => q.shortForm));
    const extra = sanitizeAppQualifications(person?.zusatzQualifikationen).filter(
      (sf) => !present.has(sf),
    );
    if (!extra.length) return entry;
    return {
      ...entry,
      qualifications: [
        ...(entry.qualifications ?? []),
        ...extra.map(
          (shortForm): CrewQualification =>
            known.get(shortForm) ?? {
              id: `app:${shortForm}`,
              shortForm,
              name: shortForm,
              order: APP_QUALIFICATION_ORDER,
              ...APP_QUALIFICATION_COLORS,
            },
        ),
      ],
    };
  });
}
