import type { ReplacedBy } from '../crewProposal/crewDisplay';

/** Funktionen, deren Besetzung am Fahrzeug klein angezeigt wird. */
export const SUMMARY_FUNKTIONEN = ['Gruppenkommandant', 'Maschinist', 'Atemschutzträger'];
/** Zusätzlich angezeigt, aber nur wenn besetzt — fehlend wäre sie Lärm. */
export const SUMMARY_IF_PRESENT = ['Einsatzleiter'];

/**
 * Welche Funktionen am Fahrzeug klein erscheinen und wie oft sie besetzt sind.
 * Ersetzt laut Regel eine Funktion eine andere (EL statt GK, `replaces`) und
 * ist sie am Fahrzeug, fehlt die ersetzte nicht, sondern entfällt.
 *
 * Eine Quelle für die Anzeige in der App (`VehicleCrewSummary`) und das
 * Zusagen-Widget (`buildZusagenWidgetState`).
 */
export function vehicleSummaryEntries(
  crew: readonly { funktion: string }[],
  replacedBy: ReplacedBy,
): { id: string; count: number }[] {
  const count = (id: string) => crew.filter((c) => c.funktion === id).length;
  const extra = [...new Set([...SUMMARY_IF_PRESENT, ...Object.values(replacedBy).flat()])].filter(
    (id) => !SUMMARY_FUNKTIONEN.includes(id) && count(id) > 0,
  );
  const base = SUMMARY_FUNKTIONEN.filter(
    (id) => count(id) > 0 || !(replacedBy[id] ?? []).some((sub) => count(sub) > 0),
  );
  return [...extra, ...base].map((id) => ({ id, count: count(id) }));
}
