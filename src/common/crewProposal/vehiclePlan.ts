import { isRequirement, type EinteilungRules } from './einteilungRules';
import {
  proposeCrew,
  type CrewProposal,
  type ProposalInput,
  type ProposalPerson,
  type ProposalVehicle,
} from './proposeCrew';

/**
 * Which vehicles of the dispatch order the available people can staff
 * (docs/einteilung-vorschlag.md, „Zu wenig Personal"). Runs before
 * `proposeCrew`, which then only sees the staffable vehicles. Pure function.
 */

/** Built-in crew function with a fixed meaning (`crewFunktionen.ts`). */
const DRIVER_FUNKTION = 'Maschinist';

export type SkippedVehicle =
  /** `missing` more people are needed before this vehicle joins. */
  | { name: string; reason: 'persons'; missing: number }
  /** Nobody left who may drive it. */
  | { name: string; reason: 'driver' }
  /** Enough people, but `missing` of them lack the qualification for its seats. */
  | { name: string; reason: 'qualified'; missing: number };

export interface VehiclePlan {
  /** Vehicles to staff, in the order of the input. */
  vehicles: ProposalVehicle[];
  /** Places reserved per vehicle ID, see `ProposalInput.limits`. */
  limits?: Record<string, number>;
  /** Vehicles that stay empty, in dispatch order. */
  skipped: SkippedVehicle[];
}

/**
 * Positions of a vehicle in the stages that apply. Requirements do not count,
 * people who are on board anyway cover them.
 */
function positionCount(name: string, rules: EinteilungRules): number {
  const stages = new Set(rules.stages.map((s) => s.funktion));
  return (rules.vehicles.find((v) => v.vehicleName === name)?.positions ?? [])
    .filter((p) => stages.has(p.funktion) && !isRequirement(p.funktion))
    .reduce((count, p) => count + (p.count ?? 1), 0);
}

/**
 * Fewest people a vehicle leaves with: the group's own value, otherwise the
 * number of its positions.
 */
export function minimumCrew(vehicle: ProposalVehicle, rules: EinteilungRules): number {
  const own = rules.vehicles.find((v) => v.vehicleName === vehicle.name);
  const wanted = own?.minCrew ?? positionCount(vehicle.name, rules);
  return Math.max(1, Math.min(wanted, vehicle.seats ?? Infinity));
}

const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);

/** Both presses of the button (functions, then seats) until nobody moves. */
function runToEnd(input: ProposalInput): { persons: ProposalPerson[]; last: CrewProposal } {
  let persons = input.persons;
  for (;;) {
    const last = proposeCrew({ ...input, persons, random: undefined });
    if (!last.assignments.length) return { persons, last };
    const byPerson = new Map(last.assignments.map((a) => [a.personId, a]));
    persons = persons.map((p) => {
      const a = byPerson.get(p.id);
      return a ? { ...p, vehicleId: a.vehicleId, funktion: a.funktion } : p;
    });
  }
}

/**
 * Goes through the vehicles in dispatch order. Another vehicle joins when the
 * ones before it leave somebody without a place and everybody together covers
 * the minimum of all of them; the front vehicles then give up places, but
 * never go below their own minimum and never lose people already assigned.
 * A vehicle that does not fit is skipped, the next one is still tried.
 *
 * Without a dispatch order there is no priority, so every vehicle stays.
 */
export function planVehicles({ vehicles, persons, rules }: ProposalInput): VehiclePlan {
  const order = rules.vehicleOrder ?? [];
  if (!order.length) return { vehicles, skipped: [] };

  const priority = (v: ProposalVehicle) => {
    const at = order.indexOf(v.name);
    return at >= 0 ? at : order.length;
  };
  const ordered = [...vehicles].sort((a, b) => priority(a) - priority(b));
  const crewOn = (people: readonly ProposalPerson[], v: ProposalVehicle) =>
    people.filter((p) => p.vehicleId === v.id).length;
  const total = persons.length;
  const floor = (v: ProposalVehicle) => Math.max(minimumCrew(v, rules), crewOn(persons, v));
  const capacity = (v: ProposalVehicle) =>
    Math.max(floor(v), v.seats ?? positionCount(v.name, rules));

  /** Places per vehicle: first every minimum, then the rest front to back. */
  const limitsFor = (selection: readonly ProposalVehicle[]): Record<string, number> => {
    const limits: Record<string, number> = {};
    for (const v of selection) limits[v.id] = crewOn(persons, v);
    let left = total - sum(Object.values(limits));
    for (const target of [floor, capacity]) {
      for (const v of selection) {
        const add = Math.max(0, Math.min(left, target(v) - limits[v.id]));
        limits[v.id] += add;
        left -= add;
      }
    }
    return limits;
  };

  /** A driver position nobody without a vehicle could fill, however many come. */
  const lacksDriver = (v: ProposalVehicle): boolean => {
    const stage = rules.stages.find((s) => s.funktion === DRIVER_FUNKTION);
    const position = rules.vehicles
      .find((r) => r.vehicleName === v.name)
      ?.positions.find((p) => p.funktion === DRIVER_FUNKTION);
    if (!stage || !position) return false;
    const allowed = position.qualifications ?? stage.qualifications;
    return !persons.some(
      (p) =>
        !vehicles.some((other) => other.id === p.vehicleId) &&
        allowed.some((q) => p.qualifications.includes(q.shortForm)),
    );
  };

  /** `undefined` if the vehicle can join the selection. */
  const obstacle = (
    vehicle: ProposalVehicle,
    selection: readonly ProposalVehicle[],
  ): SkippedVehicle | undefined => {
    const { name } = vehicle;
    if (total > 0 && lacksDriver(vehicle)) return { name, reason: 'driver' };
    const joined = ordered.filter((v) => v === vehicle || selection.includes(v));
    const shortOfMinimum = sum(joined.map(floor)) - total;
    const withoutPlace = runToEnd({
      vehicles: [...selection],
      persons,
      rules,
      limits: limitsFor(selection),
    }).persons.filter((p) => !selection.some((v) => v.id === p.vehicleId)).length;
    if (shortOfMinimum > 0 || withoutPlace === 0) {
      // Without anybody left over, the vehicles before it have to fill up first.
      const untilFull = withoutPlace === 0 ? sum(selection.map(capacity)) + 1 - total : 0;
      return { name, reason: 'persons', missing: Math.max(1, shortOfMinimum, untilFull) };
    }
    // Unknown seats are never filled up; here they must at least hold the minimum.
    const trial = runToEnd({
      vehicles: joined.map((v) => ({ ...v, seats: v.seats ?? capacity(v) })),
      persons,
      rules,
      limits: limitsFor(joined),
    });
    if (trial.last.open.some((s) => s.vehicleName === name && s.funktion === DRIVER_FUNKTION)) {
      return { name, reason: 'driver' };
    }
    const missing = minimumCrew(vehicle, rules) - crewOn(trial.persons, vehicle);
    return missing > 0 ? { name, reason: 'qualified', missing } : undefined;
  };

  // Somebody put people there by hand: that vehicle goes in any case.
  let selected = ordered.filter((v) => crewOn(persons, v) > 0);
  for (const vehicle of ordered) {
    if (selected.includes(vehicle) || obstacle(vehicle, selected)) continue;
    selected = ordered.filter((v) => v === vehicle || selected.includes(v));
  }

  return {
    vehicles: vehicles.filter((v) => selected.includes(v)),
    limits: limitsFor(selected),
    // Against the final selection, so the numbers say what is missing now.
    skipped: ordered
      .filter((v) => !selected.includes(v))
      .map((v) => obstacle(v, selected) ?? { name: v.name, reason: 'persons', missing: 1 }),
  };
}

/** `proposeCrew`, limited to the vehicles the available people can staff. */
export function proposeStaffedCrew(input: ProposalInput): CrewProposal {
  const { vehicles, limits } = planVehicles(input);
  return proposeCrew({ ...input, vehicles, limits });
}
