import { findPersonForRecipient, type FahrtenbuchPerson } from '../fahrtenbuch';
import { isReserve } from '../personal';
import { sanitizePersonRanks, type EinteilungRules } from './einteilungRules';
import { type CrewProposal, type OpenSlot, type ProposalPerson } from './proposeCrew';
import type { AlarmSample } from './qualificationCatalog';
import { planVehicles, proposeStaffedCrew, type SkippedVehicle } from './vehiclePlan';

export interface ProposalSimulation {
  /** Erster Druck: die Positionen der Stufen. */
  positions: CrewProposal;
  /** Zweiter Druck: die Sitzplätze, mit den Positionen als fix. */
  seats: CrewProposal;
  /**
   * Was nach beiden Drücken offen bleibt. Der zweite Druck sieht die Positionen
   * des ersten als fix und meldet noch offene Positionen selbst wieder —
   * deshalb nur seine Liste, nicht beide zusammen.
   */
  open: OpenSlot[];
  /** Vehicles the people are not enough for (`planVehicles`). */
  skipped: SkippedVehicle[];
  /** Zugesagt, aber im Personal als Reserve — nie eingeteilt. */
  reserve: string[];
  /** Zugesagt und eingeteilt werden könnten, aber ohne Platz geblieben. */
  unassigned: { id: string; name: string; shortForms: string[] }[];
  /** Name je Person der Simulation (Empfänger-ID). */
  names: Record<string, string>;
}

/**
 * Testlauf der Einteilungsregeln an einem vergangenen Alarm: alle mit Zusage
 * stehen ohne Fahrzeug da, die gewählten Fahrzeuge sind aktiv. Gerechnet wird
 * wie am Tablet — erst die Positionen, dann mit ihnen als fix die Sitzplätze
 * (docs/einteilung-vorschlag.md, „Testlauf").
 */
export function simulateProposal({
  sample,
  vehicleNames,
  personal,
  rules,
}: {
  sample: AlarmSample;
  vehicleNames: readonly string[];
  personal: readonly FahrtenbuchPerson[];
  rules: EinteilungRules;
}): ProposalSimulation {
  const reserve: string[] = [];
  const persons: ProposalPerson[] = [];
  const names: Record<string, string> = {};
  for (const participant of sample.participants) {
    const linked = findPersonForRecipient(personal, participant);
    if (linked && isReserve(linked)) {
      reserve.push(participant.name);
      continue;
    }
    names[participant.recipientId] = participant.name;
    persons.push({
      id: participant.recipientId,
      name: participant.name,
      vehicleId: null,
      funktion: '',
      qualifications: participant.shortForms,
      personRanks: sanitizePersonRanks(linked?.qualifikationRang),
    });
  }

  const vehicles = vehicleNames.map((name) => ({
    id: name,
    name,
    seats: rules.vehicles.find((v) => v.vehicleName === name)?.seats,
  }));

  const positions = proposeStaffedCrew({ vehicles, persons, rules });
  const afterPositions = persons.map((p) => {
    const a = positions.assignments.find((x) => x.personId === p.id);
    return a ? { ...p, vehicleId: a.vehicleId, funktion: a.funktion } : p;
  });
  const seats = proposeStaffedCrew({ vehicles, persons: afterPositions, rules });

  const placed = new Set([...positions.assignments, ...seats.assignments].map((a) => a.personId));
  const unassigned = persons
    .filter((p) => !placed.has(p.id))
    .map((p) => ({ id: p.id, name: p.name, shortForms: p.qualifications }));

  const { skipped } = planVehicles({ vehicles, persons, rules });
  return { positions, seats, open: seats.open, skipped, reserve, unassigned, names };
}
