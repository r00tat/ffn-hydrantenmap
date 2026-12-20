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
 * Mit `provided` (die Funktionen, die das Fahrzeug laut Regel vorsieht,
 * `vehicleFunktionen`) erscheint eine fehlende Funktion nur, wenn sie
 * vorgesehen ist: Ein SRF ohne ATS-Platz soll kein blasses „ATS" zeigen. Eine
 * besetzte steht immer da. Ohne `provided` (Fahrzeug ohne Regel) wie bisher
 * GK, MA und ATS.
 *
 * Eine Quelle für die Anzeige in der App (`VehicleCrewSummary`) und das
 * Zusagen-Widget (`buildZusagenWidgetState`).
 */
export function vehicleSummaryEntries(
  crew: readonly { funktion: string }[],
  replacedBy: ReplacedBy,
  provided?: readonly string[],
): { id: string; count: number }[] {
  const count = (id: string) => crew.filter((c) => c.funktion === id).length;
  const extra = [...new Set([...SUMMARY_IF_PRESENT, ...Object.values(replacedBy).flat()])].filter(
    (id) => !SUMMARY_FUNKTIONEN.includes(id) && count(id) > 0,
  );
  const base = SUMMARY_FUNKTIONEN.filter(
    (id) =>
      count(id) > 0 ||
      (!(replacedBy[id] ?? []).some((sub) => count(sub) > 0) &&
        (provided === undefined || provided.includes(id))),
  );
  return [...extra, ...base].map((id) => ({ id, count: count(id) }));
}

/**
 * Offene Pflichtpositionen eines Fahrzeugs laut Einteilungsregel
 * (`VehicleRules.positions`), je Funktion mit der Fehlmenge. Ohne Regel für das
 * Fahrzeug fehlt nichts: Ein KDO ohne ATS-Platz soll nicht „ATS fehlt" zeigen.
 * Eine ersetzende Funktion (EL statt GK, `replaces`) besetzt die ersetzte
 * Position.
 */
export function missingPositions(
  crew: readonly { funktion: string }[],
  positions: readonly { funktion: string; count?: number }[] | undefined,
  replacedBy: ReplacedBy,
): { id: string; count: number }[] {
  const have = new Map<string, number>();
  for (const c of crew) have.set(c.funktion, (have.get(c.funktion) ?? 0) + 1);
  const take = (id: string, wanted: number) => {
    const used = Math.min(have.get(id) ?? 0, wanted);
    have.set(id, (have.get(id) ?? 0) - used);
    return used;
  };
  const missing: { id: string; count: number }[] = [];
  for (const position of positions ?? []) {
    let open = Math.max(1, position.count ?? 1);
    open -= take(position.funktion, open);
    for (const sub of replacedBy[position.funktion] ?? []) open -= take(sub, open);
    if (open > 0) missing.push({ id: position.funktion, count: open });
  }
  return missing;
}
