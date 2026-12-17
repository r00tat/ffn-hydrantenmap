import type { EinteilungRules } from './einteilungRules';

/** Je ersetzter Funktion die Funktionen, die sie ersetzen (EL statt GK). */
export type ReplacedBy = Readonly<Record<string, readonly string[]>>;

/**
 * Was die Anzeige der Besatzung am Fahrzeug aus den Einteilungsregeln
 * braucht. Der Monitor darf die Regeln nicht lesen und bekommt mit seiner
 * Sitzung nur diesen Ausschnitt — ohne Ränge und Namen.
 */
export interface CrewDisplayRules {
  replacedBy: ReplacedBy;
  vehicles: { vehicleName: string; seats: number }[];
}

export function replacedByFunktion(
  rules: Pick<EinteilungRules, 'stages'> | undefined,
): ReplacedBy {
  const result: Record<string, string[]> = {};
  for (const stage of rules?.stages ?? []) {
    for (const id of stage.replaces ?? []) (result[id] ??= []).push(stage.funktion);
  }
  return result;
}

export function crewDisplayRules(rules: EinteilungRules): CrewDisplayRules {
  return {
    replacedBy: replacedByFunktion(rules),
    vehicles: rules.vehicles.flatMap(({ vehicleName, seats }) =>
      seats === undefined ? [] : [{ vehicleName, seats }],
    ),
  };
}
