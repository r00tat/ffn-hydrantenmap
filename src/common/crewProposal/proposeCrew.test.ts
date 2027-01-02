import { describe, expect, it } from 'vitest';
import type { EinteilungRules } from './einteilungRules';
import { proposeCrew, type ProposalPerson, type ProposalVehicle } from './proposeCrew';

const EL = 'Einsatzleiter';
const MA = 'Maschinist';
const GK = 'Gruppenkommandant';
const FM = 'Feuerwehrmann';

function person(
  id: string,
  qualifications: string[],
  options: Partial<ProposalPerson> = {},
): ProposalPerson {
  return {
    id,
    name: `Person ${id}`,
    vehicleId: null,
    funktion: FM,
    qualifications,
    personRanks: {},
    ...options,
  };
}

const KDTF: ProposalVehicle = { id: 'v-kdtf', name: 'KDTF', seats: 3 };
const RLFA: ProposalVehicle = { id: 'v-rlfa', name: 'RLFA', seats: 9 };
const TMB: ProposalVehicle = { id: 'v-tmb', name: 'TMB', seats: 3 };

const rules: EinteilungRules = {
  stages: [
    {
      funktion: EL,
      qualifications: [
        { shortForm: 'KDT', rank: 1 },
        { shortForm: 'KDTSTV', rank: 2 },
        { shortForm: 'ZKDT', rank: 3 },
      ],
      oncePerFirecall: true,
      vehiclePreference: ['KDTF', 'RLFA'],
      replaces: [GK],
    },
    { funktion: MA, qualifications: [{ shortForm: 'MA', rank: 1 }] },
    {
      funktion: GK,
      qualifications: [
        { shortForm: 'GK', rank: 1 },
        { shortForm: 'ZKDT', rank: 1 },
      ],
    },
  ],
  vehicles: [
    { vehicleName: 'KDTF', positions: [{ funktion: GK }] },
    {
      vehicleName: 'RLFA',
      positions: [
        { funktion: GK },
        { funktion: MA, qualifications: [{ shortForm: 'RLF', rank: 1 }] },
      ],
    },
    {
      vehicleName: 'TMB',
      positions: [{ funktion: MA, qualifications: [{ shortForm: 'TMB', rank: 1 }] }],
      seatQualifications: [
        { shortForm: 'TMB', rank: 1 },
        { shortForm: 'KOR', rank: 1 },
      ],
    },
  ],
};

function placeOf(result: ReturnType<typeof proposeCrew>, personId: string) {
  const a = result.assignments.find((x) => x.personId === personId);
  return a ? `${a.vehicleName}/${a.funktion}` : undefined;
}

describe('proposeCrew — Einsatzleiter', () => {
  it('nimmt den Kommandanten vor Stellvertreter und Zugskommandant', () => {
    const result = proposeCrew({
      vehicles: [KDTF, RLFA],
      persons: [person('z', ['ZKDT']), person('s', ['KDTSTV']), person('k', ['KDT'])],
      rules,
    });
    expect(placeOf(result, 'k')).toBe(`KDTF/${EL}`);
  });

  it('nimmt ohne Kommandanten den Stellvertreter', () => {
    const result = proposeCrew({
      vehicles: [KDTF],
      persons: [person('z', ['ZKDT']), person('s', ['KDTSTV'])],
      rules,
    });
    expect(placeOf(result, 's')).toBe(`KDTF/${EL}`);
  });

  it('lässt den GK auf dem Fahrzeug des Einsatzleiters entfallen', () => {
    const result = proposeCrew({ vehicles: [KDTF], persons: [person('k', ['KDT'])], rules });
    expect(placeOf(result, 'k')).toBe(`KDTF/${EL}`);
    expect(result.open).toEqual([]);
  });

  it('setzt den EL ins nächste Fahrzeug der Vorzugsliste, wenn das KDTF nicht aktiv ist', () => {
    const result = proposeCrew({ vehicles: [TMB, RLFA], persons: [person('k', ['KDT'])], rules });
    expect(placeOf(result, 'k')).toBe(`RLFA/${EL}`);
  });

  it('besetzt keinen zweiten EL, wenn schon einer eingeteilt ist', () => {
    const result = proposeCrew({
      vehicles: [KDTF, RLFA],
      persons: [
        person('s', ['KDTSTV'], { vehicleId: RLFA.id, funktion: EL }),
        person('k', ['KDT']),
      ],
      rules,
    });
    expect(placeOf(result, 'k')).not.toBe(`KDTF/${EL}`);
    expect(result.assignments.filter((a) => a.funktion === EL)).toEqual([]);
  });
});

describe('proposeCrew — Einsatzleiter überörtlich', () => {
  const ZK = 'Zugskommandant';
  const TLFA: ProposalVehicle = { id: 'v-tlfa', name: 'TLFA', seats: 9 };
  const zkRules: EinteilungRules = {
    stages: [
      { ...rules.stages[0], replaces: [ZK, GK] },
      { funktion: ZK, qualifications: [{ shortForm: 'ZKDT', rank: 1 }] },
      ...rules.stages.slice(1),
    ],
    vehicles: [
      ...rules.vehicles,
      { vehicleName: 'TLFA', positions: [{ funktion: ZK }, { funktion: GK }] },
    ],
  };

  it('ersetzt auf dem Fahrzeug des EL die erste offene Funktion der Liste (ZK vor GK)', () => {
    const result = proposeCrew({
      vehicles: [TLFA],
      persons: [person('k', ['KDT']), person('g', ['GK'])],
      rules: { ...zkRules, stages: [{ ...zkRules.stages[0], vehiclePreference: ['TLFA'] }, ...zkRules.stages.slice(1)] },
    });
    expect(placeOf(result, 'k')).toBe(`TLFA/${EL}`);
    expect(placeOf(result, 'g')).toBe(`TLFA/${GK}`);
    expect(result.replaced).toEqual([{ vehicleName: 'TLFA', funktion: ZK, by: EL }]);
    expect(result.open).toEqual([]);
  });

  it('ersetzt den GK, wenn das Fahrzeug keinen ZK hat', () => {
    const result = proposeCrew({
      vehicles: [RLFA],
      persons: [person('k', ['KDT'])],
      rules: zkRules,
    });
    expect(placeOf(result, 'k')).toBe(`RLFA/${EL}`);
    expect(result.replaced).toEqual([{ vehicleName: 'RLFA', funktion: GK, by: EL }]);
  });

  it('setzt den EL ohne Fahrzeug der Vorzugsliste ins erste Fahrzeug der Ausrückeordnung', () => {
    const result = proposeCrew({
      vehicles: [TMB, TLFA],
      persons: [person('k', ['KDT'])],
      rules: { ...zkRules, vehicleOrder: ['TLFA', 'TMB'] },
    });
    expect(placeOf(result, 'k')).toBe(`TLFA/${EL}`);
  });
});

describe('proposeCrew — Positionen', () => {
  it('schont knappe Personen für spätere Stufen', () => {
    // a kann MA (RLF) und GK, b nur MA (RLF). MA kommt vor GK — trotzdem wird
    // b Maschinist, sonst fehlte der GK.
    const result = proposeCrew({
      vehicles: [RLFA],
      persons: [person('a', ['RLF', 'GK']), person('b', ['RLF'])],
      rules,
    });
    expect(placeOf(result, 'b')).toBe(`RLFA/${MA}`);
    expect(placeOf(result, 'a')).toBe(`RLFA/${GK}`);
  });

  it('bevorzugt die Person mit besserem Rang in der Qualifikation', () => {
    const result = proposeCrew({
      vehicles: [RLFA],
      persons: [person('a', ['RLF']), person('b', ['RLF'], { personRanks: { RLF: 1 } })],
      rules,
    });
    expect(placeOf(result, 'b')).toBe(`RLFA/${MA}`);
  });

  it('setzt einen Rang über der Vorgabe hinter Personen ohne Rang', () => {
    const result = proposeCrew({
      vehicles: [RLFA],
      persons: [person('a', ['RLF'], { personRanks: { RLF: 70 } }), person('b', ['RLF'])],
      rules,
    });
    expect(placeOf(result, 'b')).toBe(`RLFA/${MA}`);
  });

  it('nimmt bei Gleichstand ohne Zufall die Reihenfolge nach Namen', () => {
    const persons = [person('b', ['RLF']), person('a', ['RLF'])];
    const result = proposeCrew({ vehicles: [RLFA], persons, rules });
    expect(placeOf(result, 'a')).toBe(`RLFA/${MA}`);
  });

  it('mischt bei Gleichstand mit dem übergebenen Zufall', () => {
    const persons = [person('a', ['RLF']), person('b', ['RLF'])];
    // Fisher-Yates mit 0 tauscht die zwei, mit knapp 1 bleibt die Reihenfolge.
    const swapped = proposeCrew({ vehicles: [RLFA], persons, rules, random: () => 0 });
    expect(placeOf(swapped, 'b')).toBe(`RLFA/${MA}`);
    const kept = proposeCrew({ vehicles: [RLFA], persons, rules, random: () => 0.999 });
    expect(placeOf(kept, 'a')).toBe(`RLFA/${MA}`);
  });

  it('lässt den Zufall nicht über einen besseren Rang entscheiden', () => {
    const persons = [person('a', ['RLF'], { personRanks: { RLF: 1 } }), person('b', ['RLF'])];
    const result = proposeCrew({ vehicles: [RLFA], persons, rules, random: () => 0 });
    expect(placeOf(result, 'a')).toBe(`RLFA/${MA}`);
  });

  it('wertet den Rang der Qualifikation vor dem Rang der Person', () => {
    const result = proposeCrew({
      vehicles: [KDTF],
      persons: [person('k', ['KDT']), person('s', ['KDTSTV'], { personRanks: { KDTSTV: 1 } })],
      rules,
    });
    expect(placeOf(result, 'k')).toBe(`KDTF/${EL}`);
  });

  it('macht niemanden durch einen Rang in der App berechtigt', () => {
    const result = proposeCrew({
      vehicles: [RLFA],
      persons: [person('a', [], { personRanks: { RLF: 1 } })],
      rules,
    });
    // Ohne besetzbare Position füllt der Aufruf Sitzplätze: a fährt mit,
    // aber nicht als Maschinist.
    expect(placeOf(result, 'a')).toBe(`RLFA/${FM}`);
    expect(result.open).toContainEqual({ vehicleName: 'RLFA', funktion: MA, kind: 'position' });
  });

  it('lässt Eingeteilte stehen und rechnet ihre Position ein', () => {
    const result = proposeCrew({
      vehicles: [RLFA],
      persons: [
        person('fix', ['RLF'], { vehicleId: RLFA.id, funktion: MA }),
        person('b', ['RLF', 'GK']),
      ],
      rules,
    });
    expect(placeOf(result, 'fix')).toBeUndefined();
    expect(placeOf(result, 'b')).toBe(`RLFA/${GK}`);
  });

  it('meldet offene Positionen', () => {
    const result = proposeCrew({ vehicles: [RLFA], persons: [], rules });
    // Nach Fahrzeug, dann in der Reihenfolge der Stufen.
    expect(result.open).toEqual([
      { vehicleName: 'RLFA', funktion: EL, kind: 'position' },
      { vehicleName: 'RLFA', funktion: MA, kind: 'position' },
      { vehicleName: 'RLFA', funktion: GK, kind: 'position' },
    ]);
  });

  it('liefert bei gleicher Eingabe dasselbe Ergebnis', () => {
    const input = {
      vehicles: [KDTF, RLFA],
      persons: [person('a', ['RLF', 'GK']), person('b', ['GK']), person('c', ['ZKDT'])],
      rules,
    };
    expect(proposeCrew(input)).toEqual(proposeCrew(input));
  });
});

describe('proposeCrew — Sitzplätze', () => {
  it('füllt erst dann Sitzplätze, wenn keine Position mehr zu besetzen ist', () => {
    const first = proposeCrew({
      vehicles: [RLFA],
      persons: [person('m', ['RLF']), person('g', ['GK']), person('x', [])],
      rules,
    });
    expect(first.mode).toBe('positions');
    expect(placeOf(first, 'x')).toBeUndefined();

    const second = proposeCrew({
      vehicles: [RLFA],
      persons: [
        person('m', ['RLF'], { vehicleId: RLFA.id, funktion: MA }),
        person('g', ['GK'], { vehicleId: RLFA.id, funktion: GK }),
        person('x', []),
      ],
      rules,
    });
    expect(second.mode).toBe('seats');
    expect(placeOf(second, 'x')).toBe(`RLFA/${FM}`);
  });

  it('füllt nicht über die Sitzplätze hinaus und lässt Fahrzeuge ohne Sitzplatzzahl aus', () => {
    const small: ProposalVehicle = { id: 'v-small', name: 'KLF', seats: 2 };
    const noSeats: ProposalVehicle = { id: 'v-none', name: 'MTF' };
    const result = proposeCrew({
      vehicles: [small, noSeats],
      persons: [person('a', []), person('b', []), person('c', [])],
      rules,
    });
    expect(result.mode).toBe('seats');
    expect(result.assignments.map((a) => a.vehicleName)).toEqual(['KLF', 'KLF']);
  });

  it('setzt auf die TMB nur Personen mit TMB oder KOR', () => {
    const result = proposeCrew({
      vehicles: [TMB],
      persons: [
        person('fahrer', ['TMB'], { vehicleId: TMB.id, funktion: MA }),
        person('korb', ['KOR']),
        person('ohne', []),
      ],
      rules,
    });
    expect(result.mode).toBe('seats');
    expect(placeOf(result, 'korb')).toBe(`TMB/${FM}`);
    expect(placeOf(result, 'ohne')).toBeUndefined();
    expect(result.open).toContainEqual({ vehicleName: 'TMB', funktion: FM, kind: 'seat' });
  });
});

describe('proposeCrew – Erklärung', () => {
  it('nennt je Einteilung Stufe, Kürzel und beide Ränge', () => {
    const proposal = proposeCrew({
      vehicles: [KDTF],
      persons: [person('a', ['KDTSTV'], { personRanks: { KDTSTV: 2 } }), person('b', ['ZKDT'])],
      rules,
    });
    const el = proposal.assignments.find((a) => a.funktion === EL);
    expect(el?.personId).toBe('a');
    expect(el?.reason).toEqual({
      stageIndex: 0,
      shortForm: 'KDTSTV',
      qualificationRank: 2,
      personRank: 2,
      candidates: 2,
    });
  });

  it('meldet Positionen, die eine frühere Stufe ersetzt', () => {
    const proposal = proposeCrew({
      vehicles: [KDTF],
      persons: [person('a', ['KDT']), person('b', ['GK'])],
      rules,
    });
    expect(proposal.replaced).toEqual([{ vehicleName: 'KDTF', funktion: GK, by: EL }]);
  });
});

describe('proposeCrew – Ausrückeordnung', () => {
  const RLF: ProposalVehicle = { id: 'v-rlf', name: 'RLFA', seats: 4 };
  const VF: ProposalVehicle = { id: 'v-vf', name: 'VF-KAT', seats: 9 };
  const orderRules = (vehicleOrder: string[]): EinteilungRules => ({
    stages: [{ funktion: MA, qualifications: [{ shortForm: 'MA', rank: 1 }] }],
    vehicles: [
      { vehicleName: 'RLFA', positions: [{ funktion: MA }] },
      { vehicleName: 'VF-KAT', positions: [{ funktion: MA }] },
    ],
    vehicleOrder,
  });

  it('besetzt bei Knappheit zuerst das Fahrzeug weiter vorne', () => {
    const persons = [person('a', ['MA'])];
    const first = proposeCrew({
      vehicles: [VF, RLF],
      persons,
      rules: orderRules(['RLFA', 'VF-KAT']),
    });
    expect(first.assignments.map((a) => a.vehicleName)).toEqual(['RLFA']);
    const reversed = proposeCrew({
      vehicles: [RLF, VF],
      persons,
      rules: orderRules(['VF-KAT', 'RLFA']),
    });
    expect(reversed.assignments.map((a) => a.vehicleName)).toEqual(['VF-KAT']);
  });

  it('setzt die Reihenfolge der Fahrzeuge über den Rang der Qualifikation', () => {
    const rules: EinteilungRules = {
      stages: [{ funktion: MA, qualifications: [{ shortForm: 'MA', rank: 1 }] }],
      vehicles: [
        {
          vehicleName: 'RLFA',
          positions: [
            {
              funktion: MA,
              qualifications: [
                { shortForm: 'RLF', rank: 1 },
                { shortForm: 'MA', rank: 2 },
              ],
            },
          ],
        },
        { vehicleName: 'VF-KAT', positions: [{ funktion: MA }] },
      ],
      vehicleOrder: ['RLFA'],
    };
    const proposal = proposeCrew({ vehicles: [RLF, VF], persons: [person('a', ['MA'])], rules });
    expect(proposal.assignments.map((a) => a.vehicleName)).toEqual(['RLFA']);
  });

  it('besetzt trotzdem so viele Positionen wie möglich', () => {
    const rules: EinteilungRules = {
      ...orderRules(['RLFA', 'VF-KAT']),
      vehicles: [
        {
          vehicleName: 'RLFA',
          positions: [{ funktion: MA, qualifications: [{ shortForm: 'RLF', rank: 1 }] }],
        },
        { vehicleName: 'VF-KAT', positions: [{ funktion: MA }] },
      ],
    };
    const proposal = proposeCrew({
      vehicles: [RLF, VF],
      persons: [person('a', ['RLF', 'MA']), person('b', ['MA'])],
      rules,
    });
    expect(
      Object.fromEntries(proposal.assignments.map((a) => [a.vehicleName, a.personId])),
    ).toEqual({
      RLFA: 'a',
      'VF-KAT': 'b',
    });
  });

  it('füllt freie Sitzplätze zuerst auf dem Fahrzeug weiter vorne', () => {
    const rules: EinteilungRules = {
      stages: [{ funktion: MA, qualifications: [{ shortForm: 'MA', rank: 1 }] }],
      vehicles: [],
      vehicleOrder: ['RLFA', 'VF-KAT'],
    };
    const proposal = proposeCrew({ vehicles: [VF, RLF], persons: [person('a', [])], rules });
    expect(proposal.mode).toBe('seats');
    expect(proposal.assignments.map((a) => a.vehicleName)).toEqual(['RLFA']);
  });
});

describe('proposeCrew — Rang für Sitzplätze (FM)', () => {
  const MTF: ProposalVehicle = { id: 'v-mtf', name: 'MTF', seats: 1 };
  const LAST: ProposalVehicle = { id: 'v-last', name: 'LAST', seats: 1 };
  const seatRules: EinteilungRules = {
    stages: [],
    vehicles: [],
    vehicleOrder: ['MTF', 'LAST'],
  };

  it('setzt den besseren FM-Rang ins vordere Fahrzeug', () => {
    const result = proposeCrew({
      vehicles: [MTF, LAST],
      persons: [person('a', []), person('b', [], { personRanks: { FM: 1 } })],
      rules: seatRules,
    });
    expect(placeOf(result, 'b')).toBe(`MTF/${FM}`);
    expect(placeOf(result, 'a')).toBe(`LAST/${FM}`);
  });

  it('setzt einen FM-Rang über 50 hinter alle ohne Rang', () => {
    const result = proposeCrew({
      vehicles: [MTF],
      persons: [person('a', [], { personRanks: { FM: 80 } }), person('b', [])],
      rules: seatRules,
      random: () => 0.999,
    });
    expect(placeOf(result, 'b')).toBe(`MTF/${FM}`);
    expect(placeOf(result, 'a')).toBeUndefined();
  });
});

describe('proposeCrew — Anforderung ohne Funktion', () => {
  const TECH = 'anforderung:tech';
  const techRules: EinteilungRules = {
    stages: [
      { funktion: MA, qualifications: [{ shortForm: 'MA', rank: 1 }] },
      { funktion: TECH, requirement: 'Technik', qualifications: [{ shortForm: 'TEC', rank: 1 }] },
    ],
    vehicles: [
      { vehicleName: 'RLFA', positions: [{ funktion: MA }, { funktion: TECH, count: 2 }], seats: 9 },
    ],
  };

  it('setzt Personen mit dem Kürzel aufs Fahrzeug, ohne ihnen eine Funktion zu geben', () => {
    const result = proposeCrew({
      vehicles: [RLFA],
      persons: [person('a', ['TEC']), person('b', ['TEC']), person('c', [])],
      rules: techRules,
    });
    expect(result.mode).toBe('positions');
    expect(result.assignments.map((a) => [a.personId, a.vehicleName, a.funktion])).toEqual([
      ['a', 'RLFA', FM],
      ['b', 'RLFA', FM],
    ]);
    expect(result.assignments[0].reason?.stageIndex).toBe(1);
  });

  it('rechnet schon eingeteilte mit dem Kürzel an, auch mit anderer Funktion', () => {
    const result = proposeCrew({
      vehicles: [RLFA],
      persons: [
        person('ma', ['MA', 'TEC'], { vehicleId: RLFA.id, funktion: MA }),
        person('fm', ['TEC'], { vehicleId: RLFA.id }),
        person('x', ['TEC']),
      ],
      rules: techRules,
    });
    // Zwei Plätze, beide schon gedeckt: nichts zu tun, nächster Druck füllt Sitze.
    expect(result.mode).toBe('seats');
    expect(result.open).toEqual([]);
  });

  it('zählt Personen an, die dieser Vorschlag in einer früheren Stufe setzt', () => {
    const result = proposeCrew({
      vehicles: [RLFA],
      persons: [person('ma', ['MA', 'TEC']), person('t', ['TEC']), person('u', ['TEC'])],
      rules: techRules,
    });
    expect(result.assignments.map((a) => [a.personId, a.funktion])).toEqual([
      ['ma', MA],
      ['t', FM],
    ]);
  });

  it('meldet offene Plätze der Anforderung', () => {
    const result = proposeCrew({ vehicles: [RLFA], persons: [person('a', ['TEC'])], rules: techRules });
    expect(result.open).toEqual([
      { vehicleName: 'RLFA', funktion: MA, kind: 'position' },
      { vehicleName: 'RLFA', funktion: TECH, kind: 'position' },
    ]);
  });
});

describe('proposeCrew — vehicles outside the dispatch order', () => {
  const MTFA: ProposalVehicle = { id: 'v-mtfa', name: 'MTFA', seats: 9 };
  const extraRules: EinteilungRules = {
    stages: [
      {
        funktion: MA,
        qualifications: [
          { shortForm: 'TMB', rank: 1 },
          { shortForm: 'KRF', rank: 1 },
        ],
      },
    ],
    vehicles: [
      ...rules.vehicles.filter((v) => v.vehicleName === 'TMB'),
      { vehicleName: 'MTFA', positions: [{ funktion: MA }] },
    ],
    vehicleOrder: ['TMB'],
  };
  const driver = person('driver', ['TMB'], { vehicleId: 'v-tmb', funktion: MA });
  // Best personal rank of all, but it is the rank for the TMB.
  const preferred = person('preferred', ['TMB', 'KRF'], { personRanks: { TMB: 40 } });

  it('leave people to the open qualified seats of the order', () => {
    const persons = [driver, preferred, person('other', ['KRF'])];
    const first = proposeCrew({ vehicles: [TMB, MTFA], persons, rules: extraRules });
    expect(placeOf(first, 'other')).toBe(`MTFA/${MA}`);
    expect(placeOf(first, 'preferred')).toBeUndefined();

    const seated = persons.map((p) =>
      p.id === 'other' ? { ...p, vehicleId: 'v-mtfa', funktion: MA } : p,
    );
    const second = proposeCrew({ vehicles: [TMB, MTFA], persons: seated, rules: extraRules });
    expect(placeOf(second, 'preferred')).toBe(`TMB/${FM}`);
  });

  it('still take them when nobody else can do it', () => {
    const result = proposeCrew({
      vehicles: [TMB, MTFA],
      persons: [driver, preferred, person('other', [])],
      rules: extraRules,
    });
    expect(placeOf(result, 'preferred')).toBe(`MTFA/${MA}`);
  });

  it('take them freely once the qualified seats are full', () => {
    const result = proposeCrew({
      vehicles: [{ ...TMB, seats: 1 }, MTFA],
      persons: [driver, preferred, person('other', ['KRF'])],
      rules: extraRules,
    });
    expect(placeOf(result, 'preferred')).toBe(`MTFA/${MA}`);
  });
});

describe('proposeCrew — qualified people on the front seats', () => {
  const ATS = 'Atemschutzträger';
  const PUMPER: ProposalVehicle = { id: 'v-rlfa', name: 'RLFA', seats: 3 };
  const BUS: ProposalVehicle = { id: 'v-mtfa', name: 'MTFA', seats: 9 };
  const seatRules: EinteilungRules = {
    stages: [
      {
        funktion: MA,
        qualifications: [
          { shortForm: 'RLF', rank: 1 },
          { shortForm: 'KRF', rank: 1 },
        ],
      },
      { funktion: ATS, qualifications: [{ shortForm: 'ATS', rank: 1 }] },
    ],
    vehicles: [
      {
        vehicleName: 'RLFA',
        positions: [
          { funktion: MA, qualifications: [{ shortForm: 'RLF', rank: 1 }] },
          { funktion: ATS },
        ],
      },
    ],
    vehicleOrder: ['RLFA', 'MTFA'],
  };
  const aboard = [
    person('ma', ['RLF'], { vehicleId: 'v-rlfa', funktion: MA }),
    person('ats', ['ATS'], { vehicleId: 'v-rlfa', funktion: ATS }),
  ];
  const seatedOnPumper = (...free: ProposalPerson[]) =>
    proposeCrew({
      vehicles: [BUS, PUMPER],
      persons: [...aboard, ...free],
      rules: seatRules,
    })
      .assignments.filter((a) => a.vehicleName === 'RLFA')
      .map((a) => a.personId);

  it('prefer who could take most functions of that vehicle', () => {
    expect(
      seatedOnPumper(person('a', []), person('b', ['KRF']), person('c', ['ATS']), person('d', ['ATS', 'RLF'])),
    ).toEqual(['d']);
  });

  it('then who could take any function at all', () => {
    expect(seatedOnPumper(person('a', []), person('b', ['KRF']))).toEqual(['b']);
  });

  it('ignore qualifications without a function in the rules', () => {
    expect(seatedOnPumper(person('a', []), person('b', ['BOT', 'XYZ']))).toEqual(['a']);
  });

  it('but the own FM rank decides first', () => {
    expect(
      seatedOnPumper(person('a', [], { personRanks: { FM: 10 } }), person('b', ['ATS', 'RLF'])),
    ).toEqual(['a']);
  });
});

describe('proposeCrew — people on board as FM', () => {
  const ATS = 'Atemschutzträger';
  const car: ProposalVehicle = { id: 'v-car', name: 'KDTF', seats: 2 };
  const carRules: EinteilungRules = {
    stages: [
      {
        funktion: EL,
        qualifications: [{ shortForm: 'EL', rank: 1 }],
        oncePerFirecall: true,
        vehiclePreference: ['KDTF'],
        replaces: [GK],
      },
      { funktion: GK, qualifications: [{ shortForm: 'GK', rank: 1 }] },
      { funktion: MA, qualifications: [{ shortForm: 'RLF', rank: 1 }] },
      { funktion: ATS, qualifications: [{ shortForm: 'ATS', rank: 1 }] },
    ],
    vehicles: [
      {
        vehicleName: 'KDTF',
        positions: [
          { funktion: GK },
          { funktion: MA, qualifications: [{ shortForm: 'EL', rank: 1 }] },
        ],
      },
      {
        vehicleName: 'RLFA',
        positions: [{ funktion: GK }, { funktion: MA }, { funktion: ATS, count: 2 }],
      },
    ],
  };
  const leader = person('el', ['EL'], { vehicleId: car.id, funktion: EL });

  it('take over the open function of a full vehicle', () => {
    const result = proposeCrew({
      vehicles: [car],
      persons: [leader, person('fm', ['EL'], { vehicleId: car.id })],
      rules: carRules,
      limits: { [car.id]: 2 },
    });
    expect(result.mode).toBe('positions');
    expect(result.assignments).toHaveLength(1);
    expect(placeOf(result, 'fm')).toBe(`KDTF/${MA}`);
    expect(result.open).toEqual([]);
  });

  it.each([
    [GK, 'GK'],
    [MA, 'RLF'],
    [ATS, 'ATS'],
  ])('can become %s', (funktion, shortForm) => {
    const result = proposeCrew({
      vehicles: [RLFA],
      persons: [leader, person('fm', [shortForm], { vehicleId: RLFA.id })],
      rules: { ...carRules, stages: carRules.stages.slice(1) },
    });
    expect(placeOf(result, 'fm')).toBe(`RLFA/${funktion}`);
  });

  it('come before people without a vehicle, even with a worse rank', () => {
    const result = proposeCrew({
      vehicles: [RLFA],
      persons: [
        person('fm', ['RLF'], { vehicleId: RLFA.id, personRanks: { RLF: 90 } }),
        person('free', ['RLF'], { personRanks: { RLF: 1 } }),
      ],
      rules: carRules,
    });
    expect(placeOf(result, 'fm')).toBe(`RLFA/${MA}`);
    expect(placeOf(result, 'free')).toBeUndefined();
  });

  it('become incident commander only with the better rank', () => {
    const persons = (rank: number) => [
      person('fm', ['EL'], { vehicleId: car.id, personRanks: { EL: rank } }),
      person('free', ['EL'], { personRanks: { EL: 2 } }),
    ];
    const worse = proposeCrew({ vehicles: [car], persons: persons(3), rules: carRules });
    expect(placeOf(worse, 'free')).toBe(`KDTF/${EL}`);
    expect(placeOf(worse, 'fm')).toBe(`KDTF/${MA}`);
    const better = proposeCrew({ vehicles: [car], persons: persons(1), rules: carRules });
    expect(placeOf(better, 'fm')).toBe(`KDTF/${EL}`);
  });

  it('never change the vehicle and never lose another function', () => {
    const result = proposeCrew({
      vehicles: [car, RLFA],
      persons: [
        leader,
        person('other', ['RLF'], { vehicleId: car.id }),
        person('ats', ['RLF', 'ATS'], { vehicleId: RLFA.id, funktion: ATS }),
      ],
      rules: carRules,
    });
    expect(result.assignments).toEqual([]);
  });

  it('do not take a second place when they change the function', () => {
    const result = proposeCrew({
      vehicles: [RLFA],
      persons: [person('fm', ['GK'], { vehicleId: RLFA.id }), person('free', ['RLF'])],
      rules: carRules,
      limits: { [RLFA.id]: 2 },
    });
    expect(placeOf(result, 'fm')).toBe(`RLFA/${GK}`);
    expect(placeOf(result, 'free')).toBe(`RLFA/${MA}`);
  });
});
