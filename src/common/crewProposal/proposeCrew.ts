import { DEFAULT_CREW_FUNKTION } from '../crewFunktionen';
import {
  DEFAULT_QUALIFICATION_RANK,
  isRequirement,
  SEAT_RANK_KEY,
  rankOf,
  type EinteilungRules,
  type QualificationRank,
} from './einteilungRules';
import { solveAssignment } from './hungarian';

/**
 * Einteilungsvorschlag: besetzt die aktiven Fahrzeuge nach den Regeln der
 * Gruppe (docs/einteilung-vorschlag.md). Reine Funktion ohne Firebase.
 *
 * Die Stufen (EL, MA, GK …) werden der Reihe nach besetzt, jede für sich
 * exakt mit der Ungarischen Methode. Die Kosten sind gestuft: zuerst so viele
 * Positionen wie möglich, dann der Rang der Qualifikation, dann der Rang der
 * Person, dann wer für spätere Stufen knapp ist. Sind keine Positionen mehr
 * zu besetzen, füllt der nächste Aufruf die Sitzplätze.
 */

export interface ProposalVehicle {
  id: string;
  name: string;
  /** Sitzplätze insgesamt; ohne Angabe werden keine aufgefüllt. */
  seats?: number;
}

export interface ProposalPerson {
  id: string;
  name: string;
  vehicleId: string | null;
  funktion: string;
  /** Kürzel laut BlaulichtSMS am Alarm — nur sie machen berechtigt. */
  qualifications: string[];
  /** Rang der Person je Kürzel aus dem Personal. */
  personRanks: Record<string, number>;
}

/** Warum eine Person eine Position bekam — für die Erklärung im Testlauf. */
export interface AssignmentReason {
  /** Index der Stufe; fehlt bei Sitzplätzen. */
  stageIndex?: number;
  /** Das Kürzel, über das die Person passte; fehlt bei freien Sitzplätzen. */
  shortForm?: string;
  qualificationRank?: number;
  personRank?: number;
  /** Wie viele für diese Stufe überhaupt in Frage kamen. */
  candidates?: number;
}

export interface ProposalAssignment {
  personId: string;
  vehicleId: string;
  vehicleName: string;
  funktion: string;
  reason?: AssignmentReason;
}

/** Eine Position, die wegfiel, weil eine frühere Stufe sie ersetzt. */
export interface ReplacedSlot {
  vehicleName: string;
  funktion: string;
  by: string;
}

export interface OpenSlot {
  vehicleName: string;
  funktion: string;
  kind: 'position' | 'seat';
}

export interface CrewProposal {
  mode: 'positions' | 'seats';
  assignments: ProposalAssignment[];
  open: OpenSlot[];
  replaced: ReplacedSlot[];
}

export interface ProposalInput {
  vehicles: ProposalVehicle[];
  persons: ProposalPerson[];
  rules: EinteilungRules;
  /**
   * Places per vehicle ID when people are short (`planVehicles`): functions
   * stop there, and seats beyond it are only filled once every vehicle has
   * reached its limit. Without an entry only the seats count.
   */
  limits?: Record<string, number>;
  /**
   * Zufall für den Gleichstand: Ist nichts sonst entscheidend (gleicher Rang
   * der Qualifikation und der Person, gleiche Knappheit), mischt er die
   * Reihenfolge, in der die Personen in die Zuordnung gehen. Sonst kämen bei
   * jedem Einsatz dieselben zum Zug. Ohne ihn: nach Namen, für Testlauf und
   * Tests wiederholbar.
   */
  random?: () => number;
}

/**
 * Ersatzspalte „bleibt offen": teurer als jede echte Besetzung, auch auf dem
 * letzten Fahrzeug der Ausrückeordnung.
 */
const UNFILLED_COST = 1e13;
/** Nicht berechtigt: teurer als „bleibt offen", wird also nie gewählt. */
const FORBIDDEN_COST = 1e14;
/**
 * Je Platz in der Ausrückeordnung — über jedem Rang, weil das vordere Fahrzeug
 * zuerst besetzt wird (docs/einteilung-vorschlag.md). Da besetzbare
 * Positionen ein Matroid bilden, kostet das nie eine Position insgesamt.
 */
const VEHICLE_WEIGHT = 1e9;
/**
 * Taking somebody the dispatch order needs on a qualified seat onto a vehicle
 * outside of it: above every rank, below a place in the dispatch order.
 */
const RESERVED_WEIGHT = 1e8;
/**
 * Bringing somebody in although a person already on board as FM could take the
 * function: above every rank and the reserve, below a place in the dispatch order.
 */
const NOT_ABOARD_WEIGHT = 3e8;
const QUALIFICATION_WEIGHT = 100_000;
const PERSON_WEIGHT = 1_000;
const MAX_SCARCITY = 999;

interface Slot {
  stageIndex: number;
  funktion: string;
  vehicleIndex: number;
  qualifications: QualificationRank[];
  filledBy?: string;
  removed?: boolean;
}

/**
 * Bester Rang einer Person für eine Rangliste: das kleinste Paar aus Rang der
 * Qualifikation und Rang der Person in ihr. `undefined`, wenn sie keine der
 * Qualifikationen hat.
 */
function rankFor(
  person: ProposalPerson,
  list: readonly QualificationRank[],
): [number, number, string] | undefined {
  let best: [number, number, string] | undefined;
  for (const entry of list) {
    if (!person.qualifications.includes(entry.shortForm)) continue;
    const pair: [number, number, string] = [
      rankOf(entry),
      person.personRanks[entry.shortForm] ?? DEFAULT_QUALIFICATION_RANK,
      entry.shortForm,
    ];
    if (!best || pair[0] < best[0] || (pair[0] === best[0] && pair[1] < best[1])) best = pair;
  }
  return best;
}

function reasonFor(person: ProposalPerson, list: readonly QualificationRank[]): AssignmentReason {
  const rank = rankFor(person, list);
  // Den Personenrang nur nennen, wenn er eingetragen ist — die Vorgabe ist
  // keiner, auch wenn sie mit 50 mitten in der Spanne liegt.
  return rank
    ? { shortForm: rank[2], qualificationRank: rank[0], personRank: person.personRanks[rank[2]] }
    : {};
}

function byName(a: ProposalPerson, b: ProposalPerson): number {
  return a.name.localeCompare(b.name, 'de') || a.id.localeCompare(b.id);
}

/** Fisher-Yates, an Ort und Stelle. */
function shuffle<T>(items: T[], random: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(random() * (i + 1)));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

/**
 * Ordnet Slots Kandidaten exakt zu. `extraCost` erlaubt die Knappheit; das
 * Ergebnis je Slot die Person oder `undefined`.
 */
function matchSlots(
  slots: readonly {
    qualifications: QualificationRank[];
    priority?: number;
    /** Extra cost of a person on this slot; `Infinity` rules the person out. */
    penalty?: (person: ProposalPerson) => number;
  }[],
  candidates: readonly ProposalPerson[],
  extraCost: (person: ProposalPerson) => number = () => 0,
): (ProposalPerson | undefined)[] {
  if (!slots.length) return [];
  const matrix = slots.map((slot, slotIndex) => [
    ...candidates.map((person) => {
      const rank = rankFor(person, slot.qualifications);
      const penalty = slot.penalty?.(person) ?? 0;
      return rank && Number.isFinite(penalty)
        ? (slot.priority ?? 0) * VEHICLE_WEIGHT +
            rank[0] * QUALIFICATION_WEIGHT +
            rank[1] * PERSON_WEIGHT +
            penalty +
            extraCost(person)
        : FORBIDDEN_COST;
    }),
    // Je Slot eine eigene Ersatzspalte, damit jeder offen bleiben kann.
    ...slots.map((_, i) => (i === slotIndex ? UNFILLED_COST : FORBIDDEN_COST)),
  ]);
  return solveAssignment(matrix).map((column, slotIndex) =>
    column < candidates.length && matrix[slotIndex][column] < UNFILLED_COST
      ? candidates[column]
      : undefined,
  );
}

export function proposeCrew({ vehicles, persons, rules, limits, random }: ProposalInput): CrewProposal {
  const vehicleIndex = new Map(vehicles.map((v, i) => [v.id, i]));
  const isFixed = (p: ProposalPerson) => p.vehicleId !== null && vehicleIndex.has(p.vehicleId);
  const fixed = persons.filter(isFixed);
  // Die Reihenfolge entscheidet nur bei Gleichstand in den Kosten
  // (`solveAssignment` nimmt dann die erste Person).
  const ordered = persons.filter((p) => !isFixed(p)).sort(byName);
  const free = new Set(random ? shuffle(ordered, random) : ordered);
  // On a vehicle, but only as FM: may take over an open function there.
  const aboard = fixed
    .filter((p) => (p.funktion || DEFAULT_CREW_FUNKTION) === DEFAULT_CREW_FUNKTION)
    .sort(byName);
  const seated = new Set(random ? shuffle(aboard, random) : aboard);
  const promoted = new Set<ProposalPerson>();
  const assignments: ProposalAssignment[] = [];
  const replaced: ReplacedSlot[] = [];
  const rulesOf = (index: number) =>
    rules.vehicles.find((v) => v.vehicleName === vehicles[index].name);
  // Platz in der Ausrückeordnung; nicht genannte Fahrzeuge gleichrangig danach.
  const order = rules.vehicleOrder ?? [];
  const priorityOf = (index: number) => {
    const at = order.indexOf(vehicles[index].name);
    return at >= 0 ? at : order.length;
  };

  // --- Slots aufbauen ---
  const slots: Slot[] = [];
  rules.stages.forEach((stage, stageIndex) => {
    if (stage.oncePerFirecall) {
      if (fixed.some((p) => p.funktion === stage.funktion)) return;
      const preferred = (stage.vehiclePreference ?? [])
        .map((name) => vehicles.findIndex((v) => v.name === name))
        .find((i) => i >= 0);
      // Ohne Fahrzeug der Vorzugsliste (überörtlich ohne KDTF) das erste der
      // Ausrückeordnung, bei Gleichstand das erste aktive.
      const target =
        preferred ??
        vehicles.reduce<number | undefined>(
          (best, _, i) => (best === undefined || priorityOf(i) < priorityOf(best) ? i : best),
          undefined,
        );
      if (target === undefined) return;
      slots.push({
        stageIndex,
        funktion: stage.funktion,
        vehicleIndex: target,
        qualifications: stage.qualifications,
      });
      return;
    }
    vehicles.forEach((_, index) => {
      for (const position of rulesOf(index)?.positions ?? []) {
        if (position.funktion !== stage.funktion) continue;
        for (let n = 0; n < (position.count ?? 1); n++) {
          slots.push({
            stageIndex,
            funktion: stage.funktion,
            vehicleIndex: index,
            qualifications: position.qualifications ?? stage.qualifications,
          });
        }
      }
    });
  });

  // Eingeteilte belegen die Positionen ihrer Funktion auf ihrem Fahrzeug.
  for (const p of fixed) {
    const slot = slots.find(
      (s) =>
        !s.filledBy &&
        s.funktion === p.funktion &&
        s.vehicleIndex === vehicleIndex.get(p.vehicleId!),
    );
    if (slot) slot.filledBy = p.id;
  }

  const open = (s: Slot) => !s.filledBy && !s.removed;
  const funktionOnVehicle = (funktion: string, index: number) =>
    fixed.some((p) => p.funktion === funktion && vehicleIndex.get(p.vehicleId!) === index) ||
    assignments.some((a) => a.funktion === funktion && vehicleIndex.get(a.vehicleId) === index);

  const byId = new Map(persons.map((p) => [p.id, p]));
  // Wer auf einem Fahrzeug sitzt: schon eingeteilt oder von diesem Vorschlag.
  const onVehicle = (index: number): ProposalPerson[] => [
    ...fixed.filter((p) => !promoted.has(p) && vehicleIndex.get(p.vehicleId!) === index),
    ...assignments
      .filter((a) => vehicleIndex.get(a.vehicleId) === index)
      .map((a) => byId.get(a.personId)!),
  ];

  /** On board of the slot's vehicle as FM and free to take its function. */
  const isAboard = (p: ProposalPerson, s: Slot) =>
    seated.has(p) &&
    vehicleIndex.get(p.vehicleId!) === s.vehicleIndex &&
    !isRequirement(s.funktion) &&
    s.funktion !== DEFAULT_CREW_FUNKTION;
  const canTake = (p: ProposalPerson, s: Slot) =>
    (free.has(p) || isAboard(p, s)) && !!rankFor(p, s.qualifications);

  /**
   * Who would get the open qualified seats (TMB) on vehicles of the dispatch
   * order. Seats are only filled after all functions, so without this a vehicle
   * added on top would take its driver from exactly these people.
   */
  const reservedForSeats = (): ReadonlySet<ProposalPerson> => {
    const seatSlots = vehicles.flatMap((v, index) => {
      const qualifications = rulesOf(index)?.seatQualifications;
      if (!qualifications?.length || priorityOf(index) >= order.length) return [];
      const positions = slots.filter((s) => s.vehicleIndex === index && open(s)).length;
      const places = Math.min(v.seats ?? 0, limits?.[v.id] ?? Infinity);
      const count = Math.max(0, places - onVehicle(index).length - positions);
      return Array.from({ length: count }, () => ({
        qualifications,
        priority: priorityOf(index),
      }));
    });
    return new Set(matchSlots(seatSlots, [...free]).filter((p) => p !== undefined));
  };

  // --- Stufen der Reihe nach ---
  rules.stages.forEach((stage, stageIndex) => {
    // Anforderung (Technik): Wer schon auf dem Fahrzeug sitzt und ein Kürzel
    // hat, deckt einen Platz — gleich mit welcher Funktion, je Person einen.
    if (isRequirement(stage.funktion)) {
      vehicles.forEach((_, index) => {
        const qualified = onVehicle(index);
        for (const slot of slots) {
          if (slot.stageIndex !== stageIndex || slot.vehicleIndex !== index || !open(slot)) continue;
          const at = qualified.findIndex((p) => rankFor(p, slot.qualifications));
          if (at < 0) break;
          slot.filledBy = qualified[at].id;
          qualified.splice(at, 1);
        }
      });
    }
    // Leave the places free that other vehicles need for their minimum crew.
    const room = vehicles.map((v, index) => (limits?.[v.id] ?? Infinity) - onVehicle(index).length);
    // Without room a slot can still go to somebody who is on board already.
    const noRoom = new Set<Slot>();
    const stageSlots = slots.filter((s) => {
      if (s.stageIndex !== stageIndex || !open(s)) return false;
      if (room[s.vehicleIndex]-- > 0) return true;
      noRoom.add(s);
      return [...seated].some((p) => isAboard(p, s));
    });
    const available = [...free, ...seated];
    const candidates = available.filter((p) =>
      stageSlots.some((s) => canTake(p, s) && !(noRoom.has(s) && free.has(p))),
    );
    const later = slots.filter((s) => s.stageIndex > stageIndex && open(s));
    const eligibleCount = later.map((s) => available.filter((p) => canTake(p, s)).length);
    const scarcity = (person: ProposalPerson) => {
      let sum = 0;
      later.forEach((s, i) => {
        if (eligibleCount[i] > 0 && canTake(person, s)) sum += 1 / eligibleCount[i];
      });
      return Math.min(MAX_SCARCITY, Math.round(sum * 100));
    };

    const outsideOrder = (s: Slot) => order.length > 0 && priorityOf(s.vehicleIndex) >= order.length;
    const reserved = stageSlots.some(outsideOrder) ? reservedForSeats() : undefined;
    const weighted = stageSlots.map((s) => ({
      ...s,
      priority: priorityOf(s.vehicleIndex),
      penalty: (p: ProposalPerson) => {
        if (!free.has(p)) return isAboard(p, s) ? 0 : Infinity;
        if (noRoom.has(s)) return Infinity;
        // The incident commander is chosen by rank alone, wherever they sit.
        return (
          (stage.oncePerFirecall ? 0 : NOT_ABOARD_WEIGHT) +
          (outsideOrder(s) && reserved?.has(p) ? RESERVED_WEIGHT : 0)
        );
      },
    }));
    matchSlots(weighted, candidates, scarcity).forEach((person, i) => {
      if (!person) return;
      const slot = stageSlots[i];
      slot.filledBy = person.id;
      free.delete(person);
      if (seated.delete(person)) promoted.add(person);
      const vehicle = vehicles[slot.vehicleIndex];
      assignments.push({
        personId: person.id,
        vehicleId: vehicle.id,
        vehicleName: vehicle.name,
        // Eine Anforderung ist keine Funktion: Die Person fährt als FM.
        funktion: isRequirement(slot.funktion) ? DEFAULT_CREW_FUNKTION : slot.funktion,
        reason: {
          stageIndex,
          ...reasonFor(person, slot.qualifications),
          candidates: candidates.length,
        },
      });
    });

    // Wer diese Funktion fährt, ersetzt dort die erste offene der Liste
    // (EL statt ZK, sonst statt GK).
    if (stage.replaces?.length) {
      vehicles.forEach((_, index) => {
        if (!funktionOnVehicle(stage.funktion, index)) return;
        const replacedSlot = stage.replaces!
          .map((funktion) =>
            slots.find((s) => open(s) && s.funktion === funktion && s.vehicleIndex === index),
          )
          .find((s) => s !== undefined);
        if (!replacedSlot) return;
        replacedSlot.removed = true;
        replaced.push({
          vehicleName: vehicles[index].name,
          funktion: replacedSlot.funktion,
          by: stage.funktion,
        });
      });
    }
  });

  const openSlots: (OpenSlot & { order: [number, number] })[] = slots.filter(open).map((s) => ({
    vehicleName: vehicles[s.vehicleIndex].name,
    funktion: s.funktion,
    kind: 'position' as const,
    order: [s.vehicleIndex, s.stageIndex],
  }));

  let mode: CrewProposal['mode'] = 'positions';
  if (!assignments.length) {
    mode = 'seats';
    const freeSeats = vehicles.map((v, index) =>
      v.seats === undefined
        ? 0
        : Math.max(
            0,
            v.seats - fixed.filter((p) => vehicleIndex.get(p.vehicleId!) === index).length,
          ),
    );
    const seatTo = (index: number, person: ProposalPerson, reason: AssignmentReason = {}) => {
      free.delete(person);
      freeSeats[index]--;
      assignments.push({
        personId: person.id,
        vehicleId: vehicles[index].id,
        vehicleName: vehicles[index].name,
        funktion: DEFAULT_CREW_FUNKTION,
        reason,
      });
    };

    // Zuerst Sitzplätze mit Anforderung (TMB: nur TMB oder Korbfahrer).
    const restricted = vehicles
      .map((_, index) => index)
      .filter((index) => rulesOf(index)?.seatQualifications?.length);
    const seatSlots = restricted.flatMap((index) =>
      Array.from({ length: freeSeats[index] }, () => ({
        vehicleIndex: index,
        qualifications: rulesOf(index)!.seatQualifications!,
        priority: priorityOf(index),
      })),
    );
    matchSlots(seatSlots, [...free]).forEach((person, i) => {
      const slot = seatSlots[i];
      if (person) {
        seatTo(slot.vehicleIndex, person, reasonFor(person, slot.qualifications));
      } else {
        openSlots.push({
          vehicleName: vehicles[slot.vehicleIndex].name,
          funktion: DEFAULT_CREW_FUNKTION,
          kind: 'seat',
          order: [slot.vehicleIndex, Number.MAX_SAFE_INTEGER],
        });
      }
    });

    // Dann die übrigen Sitzplätze: zuerst das Fahrzeug weiter vorne in der
    // Ausrückeordnung, unter gleichrangigen das mit den meisten freien.
    const unrestricted = vehicles
      .map((_, index) => index)
      .filter((index) => !restricted.includes(index));
    // Wer zuerst einen Platz bekommt: kleiner Rang „FM" zuerst, ohne Rang die
    // Vorgabe; bei Gleichstand bleibt die (gemischte) Reihenfolge.
    const seatRank = (p: ProposalPerson) =>
      p.personRanks[SEAT_RANK_KEY] ?? DEFAULT_QUALIFICATION_RANK;
    // Equal FM rank: the front vehicle gets the better qualified people first —
    // who could take most of its own functions, then most functions at all.
    const fits = (p: ProposalPerson, lists: readonly QualificationRank[][]) =>
      lists.filter((list) => rankFor(p, list)).length;
    const stageLists = rules.stages.map((stage) => stage.qualifications);
    const seatKey = (p: ProposalPerson, index: number): number[] => {
      const own = (rulesOf(index)?.positions ?? []).flatMap((position) => {
        const stage = rules.stages.find((s) => s.funktion === position.funktion);
        return stage ? [position.qualifications ?? stage.qualifications] : [];
      });
      return [seatRank(p), -fits(p, own), -fits(p, stageLists)];
    };
    const comesBefore = (a: number[], b: number[]) => {
      const at = a.findIndex((value, i) => value !== b[i]);
      return at >= 0 && a[at] < b[at];
    };
    const fillSeats = (hasRoom: (index: number) => boolean) => {
      while (free.size) {
        let target: number | undefined;
        for (const index of unrestricted) {
          if (freeSeats[index] <= 0 || !hasRoom(index)) continue;
          if (
            target === undefined ||
            priorityOf(index) < priorityOf(target) ||
            (priorityOf(index) === priorityOf(target) && freeSeats[index] > freeSeats[target])
          ) {
            target = index;
          }
        }
        if (target === undefined) break;
        let best: { person: ProposalPerson; key: number[] } | undefined;
        for (const person of free) {
          const key = seatKey(person, target);
          if (!best || comesBefore(key, best.key)) best = { person, key };
        }
        seatTo(target, best!.person);
      }
    };
    if (limits) {
      fillSeats((index) => onVehicle(index).length < (limits[vehicles[index].id] ?? Infinity));
    }
    fillSeats(() => true);
  }

  openSlots.sort((a, b) => a.order[0] - b.order[0] || a.order[1] - b.order[1]);
  return {
    mode,
    assignments,
    open: openSlots.map(({ order: _order, ...slot }) => slot),
    replaced,
  };
}
