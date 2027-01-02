import { describe, expect, it } from 'vitest';
import type { EinteilungRules, VehicleRules } from './einteilungRules';
import type { ProposalInput, ProposalPerson } from './proposeCrew';
import { minimumCrew, planVehicles, proposeStaffedCrew } from './vehiclePlan';

const MA = 'Maschinist';
const GK = 'Gruppenkommandant';
const ATS = 'Atemschutzträger';
const FM = 'Feuerwehrmann';

const any = (shortForm: string) => [{ shortForm, rank: 1 }];

const VEHICLES: VehicleRules[] = [
  { vehicleName: 'KDTF', seats: 2, positions: [{ funktion: GK }] },
  {
    vehicleName: 'RLFA',
    seats: 8,
    positions: [{ funktion: MA }, { funktion: GK }, { funktion: ATS, count: 4 }],
  },
  { vehicleName: 'TLF', seats: 7, minCrew: 3, positions: [{ funktion: MA }, { funktion: GK }] },
  {
    vehicleName: 'TMB',
    seats: 3,
    minCrew: 2,
    positions: [{ funktion: MA, qualifications: any('TMB') }],
    seatQualifications: any('TMB'),
  },
];

function rulesFor(order: string[] | undefined, vehicles = VEHICLES): EinteilungRules {
  return {
    stages: [
      { funktion: MA, qualifications: any('MA') },
      { funktion: GK, qualifications: any('GK') },
      { funktion: ATS, qualifications: any('ATS') },
    ],
    vehicles,
    ...(order ? { vehicleOrder: order } : {}),
  };
}

function crew(count: number, qualifications = ['MA', 'GK', 'ATS']): ProposalPerson[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i}`,
    name: `Person ${String(i).padStart(2, '0')}`,
    vehicleId: null,
    funktion: FM,
    qualifications,
    personRanks: {},
  }));
}

function input(
  persons: ProposalPerson[],
  order: string[] | undefined = ['KDTF', 'RLFA', 'TLF'],
  rules = rulesFor(order),
  names = order ?? VEHICLES.map((v) => v.vehicleName),
): ProposalInput {
  return {
    persons,
    rules,
    vehicles: names.map((name) => ({
      id: name,
      name,
      seats: rules.vehicles.find((v) => v.vehicleName === name)?.seats,
    })),
  };
}

/** Presses the button until nothing changes; returns the crew per vehicle. */
function press(start: ProposalInput): Record<string, number> {
  let persons = start.persons;
  for (let i = 0; i < 6; i++) {
    const { assignments } = proposeStaffedCrew({ ...start, persons });
    if (!assignments.length) break;
    persons = persons.map((p) => {
      const a = assignments.find((x) => x.personId === p.id);
      return a ? { ...p, vehicleId: a.vehicleId, funktion: a.funktion } : p;
    });
  }
  const counts: Record<string, number> = {};
  for (const p of persons) counts[p.vehicleId ?? 'none'] = (counts[p.vehicleId ?? 'none'] ?? 0) + 1;
  return counts;
}

describe('crew distribution with too few people', () => {
  it.each([
    [9, { KDTF: 2, RLFA: 7 }],
    [10, { KDTF: 2, RLFA: 8 }],
    [11, { KDTF: 2, RLFA: 6, TLF: 3 }],
    [12, { KDTF: 2, RLFA: 7, TLF: 3 }],
    [13, { KDTF: 2, RLFA: 8, TLF: 3 }],
    [17, { KDTF: 2, RLFA: 8, TLF: 7 }],
    [19, { KDTF: 2, RLFA: 8, TLF: 7, none: 2 }],
  ])('%i people', (count, expected) => {
    expect(press(input(crew(count)))).toEqual(expected);
  });

  it('uses two people on the TLF when its minimum is two', () => {
    const rules = rulesFor(
      ['KDTF', 'RLFA', 'TLF'],
      VEHICLES.map((v) => (v.vehicleName === 'TLF' ? { ...v, minCrew: 2 } : v)),
    );
    expect(press(input(crew(12), ['KDTF', 'RLFA', 'TLF'], rules))).toEqual({
      KDTF: 2,
      RLFA: 8,
      TLF: 2,
    });
  });

  it('keeps functions within the limit when the minimum is below the positions', () => {
    const rules = rulesFor(
      ['KDTF', 'RLFA', 'TLF'],
      VEHICLES.map((v) => (v.vehicleName === 'RLFA' ? { ...v, seats: 6, minCrew: 4 } : v)),
    );
    // 2 + 6 are full, one left: the RLFA gives up two.
    expect(press(input(crew(9), ['KDTF', 'RLFA', 'TLF'], rules))).toEqual({
      KDTF: 2,
      RLFA: 4,
      TLF: 3,
    });
  });
});

describe('planVehicles', () => {
  const skipped = (i: ProposalInput) => planVehicles(i).skipped;

  it('names how many people are missing', () => {
    expect(skipped(input(crew(10)))).toEqual([{ name: 'TLF', reason: 'persons', missing: 1 }]);
    expect(skipped(input(crew(9)))).toEqual([{ name: 'TLF', reason: 'persons', missing: 2 }]);
  });

  it('skips a vehicle without a driver and tries the next one', () => {
    // Nobody may drive the TMB.
    const plan = planVehicles(input(crew(13), ['KDTF', 'RLFA', 'TMB', 'TLF']));
    expect(plan.vehicles.map((v) => v.name)).toEqual(['KDTF', 'RLFA', 'TLF']);
    expect(plan.skipped).toEqual([{ name: 'TMB', reason: 'driver' }]);
  });

  it('needs qualified people for restricted seats', () => {
    const persons = crew(13).map((p, i) =>
      i === 0 ? { ...p, qualifications: ['TMB'] } : p,
    );
    expect(skipped(input(persons, ['KDTF', 'RLFA', 'TMB']))).toEqual([
      { name: 'TMB', reason: 'qualified', missing: 1 },
    ]);
  });

  it('does not move people who are already assigned', () => {
    const persons = crew(12).map((p, i) =>
      i < 8 ? { ...p, vehicleId: 'RLFA' } : i < 10 ? { ...p, vehicleId: 'KDTF' } : p,
    );
    expect(skipped(input(persons))).toEqual([{ name: 'TLF', reason: 'persons', missing: 1 }]);
    const more = [...persons, { ...crew(1)[0], id: 'late' }];
    expect(press(input(more))).toEqual({ KDTF: 2, RLFA: 8, TLF: 3 });
  });

  it('always keeps a vehicle somebody was put on by hand', () => {
    const persons = crew(5).map((p, i) => (i === 0 ? { ...p, vehicleId: 'TLF' } : p));
    expect(planVehicles(input(persons)).vehicles.map((v) => v.name)).toContain('TLF');
  });

  it('considers vehicles outside the dispatch order last', () => {
    const order = ['KDTF', 'RLFA'];
    const i = input(crew(10), order, rulesFor(order), ['TLF', 'KDTF', 'RLFA']);
    expect(planVehicles(i).skipped.map((s) => s.name)).toEqual(['TLF']);
  });

  it('accepts a vehicle whose number of seats is unknown', () => {
    const order = ['KDTF', 'MTF'];
    const plan = planVehicles(input(crew(3, []), order));
    expect(plan.vehicles.map((v) => v.name)).toEqual(order);
  });

  it('changes nothing without a dispatch order', () => {
    const i = input(crew(3), ['KDTF', 'RLFA', 'TLF'], rulesFor(undefined));
    expect(planVehicles(i)).toEqual({ vehicles: i.vehicles, skipped: [] });
  });

  it('staffs nothing without people', () => {
    const plan = planVehicles(input([]));
    expect(plan.vehicles).toEqual([]);
    expect(plan.skipped).toHaveLength(3);
  });
});

describe('minimumCrew', () => {
  const rules = rulesFor(undefined);
  it('falls back to the positions that apply', () => {
    expect(minimumCrew({ id: 'r', name: 'RLFA', seats: 8 }, rules)).toBe(6);
    const technical = { ...rules, stages: rules.stages.filter((s) => s.funktion !== ATS) };
    expect(minimumCrew({ id: 'r', name: 'RLFA', seats: 8 }, technical)).toBe(2);
  });
  it('uses the own value, never above the seats, and at least one', () => {
    expect(minimumCrew({ id: 't', name: 'TLF', seats: 7 }, rules)).toBe(3);
    expect(minimumCrew({ id: 't', name: 'TLF', seats: 2 }, rules)).toBe(2);
    expect(minimumCrew({ id: 'x', name: 'MTF' }, rules)).toBe(1);
  });
});
