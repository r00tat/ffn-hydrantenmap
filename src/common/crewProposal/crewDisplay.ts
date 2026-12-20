import type { EinteilungRules } from './einteilungRules';

/** Je ersetzter Funktion die Funktionen, die sie ersetzen (EL statt GK). */
export type ReplacedBy = Readonly<Record<string, readonly string[]>>;

/**
 * Je Fahrzeugname die Funktionen, die es laut Einteilungsregel vorsieht
 * (`vehicleFunktionen`). Ein Fahrzeug ohne Regel fehlt: Dort ist jede
 * Funktion möglich.
 */
export type VehicleFunktionen = Readonly<Record<string, readonly string[]>>;

/**
 * Was die Anzeige der Besatzung am Fahrzeug aus den Einteilungsregeln
 * braucht. Der Monitor darf die Regeln nicht lesen und bekommt mit seiner
 * Sitzung nur diesen Ausschnitt — ohne Ränge und Namen.
 */
export interface CrewDisplayRules {
  replacedBy: ReplacedBy;
  vehicles: { vehicleName: string; seats: number }[];
  /** Fehlt bei Sitzungen von vor dem Feld: dann wie ohne Regel. */
  funktionen?: VehicleFunktionen;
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

/**
 * Welche Funktionen ein Fahrzeug vorsieht: seine Positionen, die Funktionen,
 * die eine davon ersetzen (EL statt GK, auch über mehrere Stufen), und die
 * Funktionen einmal je Einsatz, deren Vorzug das Fahrzeug nennt (oder die
 * keinen Vorzug haben). Das KDTFA ohne Position bekommt so den EL, ein SRF
 * mit nur einem Maschinisten weder GK noch ATS.
 *
 * Die Übersicht am Fahrzeug zeigt nur diese als offen an, die Personenkarte
 * bietet nur diese zur Auswahl (docs/einteilung-vorschlag.md).
 */
export function vehicleFunktionen(
  rules: Pick<EinteilungRules, 'stages' | 'vehicles'> | undefined,
): VehicleFunktionen {
  if (!rules) return {};
  const replacedBy = replacedByFunktion(rules);
  const result: Record<string, string[]> = {};
  for (const vehicle of rules.vehicles) {
    const ids: string[] = [];
    const add = (id: string) => {
      if (ids.includes(id)) return;
      ids.push(id);
      for (const sub of replacedBy[id] ?? []) add(sub);
    };
    for (const position of vehicle.positions) add(position.funktion);
    for (const stage of rules.stages) {
      if (!stage.oncePerFirecall || stage.requirement) continue;
      const preference = stage.vehiclePreference ?? [];
      if (preference.length === 0 || preference.includes(vehicle.vehicleName)) add(stage.funktion);
    }
    result[vehicle.vehicleName] = ids;
  }
  return result;
}

export function crewDisplayRules(rules: EinteilungRules): CrewDisplayRules {
  return {
    replacedBy: replacedByFunktion(rules),
    vehicles: rules.vehicles.flatMap(({ vehicleName, seats }) =>
      seats === undefined ? [] : [{ vehicleName, seats }],
    ),
    funktionen: vehicleFunktionen(rules),
  };
}
