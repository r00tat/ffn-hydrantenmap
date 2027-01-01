import { describe, expect, it } from 'vitest';
import {
  fromRankRows,
  toRankRows,
  DEFAULT_QUALIFICATION_RANK,
  rankOf,
  resolveEinteilungRules,
  sanitizeEinteilungRules,
  sanitizePersonRanks,
  sanitizeRankList,
  withDispatchOrder,
  requirementFunktionen,
  isRequirement,
  toStoredEinteilungRules,
} from './einteilungRules';

describe('rankOf', () => {
  it('nimmt 50, wenn kein Rang angegeben ist', () => {
    expect(DEFAULT_QUALIFICATION_RANK).toBe(50);
    expect(rankOf({ shortForm: 'RLF' })).toBe(DEFAULT_QUALIFICATION_RANK);
  });

  it('nimmt 50 für ungültige Ränge', () => {
    expect(rankOf({ shortForm: 'RLF', rank: 0 })).toBe(50);
    expect(rankOf({ shortForm: 'RLF', rank: -1 })).toBe(50);
    expect(rankOf({ shortForm: 'RLF', rank: 1.5 })).toBe(50);
    expect(rankOf({ shortForm: 'RLF', rank: 101 })).toBe(50);
  });

  it('nimmt einen gültigen Rang', () => {
    expect(rankOf({ shortForm: 'RLF', rank: 2 })).toBe(2);
  });
});

describe('sanitizeRankList', () => {
  it('trimmt Kürzel und verwirft leere und doppelte', () => {
    expect(
      sanitizeRankList([
        { shortForm: ' KDT ', rank: 1 },
        { shortForm: '' },
        { shortForm: 'KDT', rank: 3 },
        { shortForm: 'ZKDT', rank: 'x' },
        'kaputt',
      ]),
    ).toEqual([
      { shortForm: 'KDT', rank: 1 },
      { shortForm: 'ZKDT', rank: 2 },
    ]);
  });

  it('nummeriert dicht und gibt Einträgen ohne Rang einen, wie der Editor sie zeigt', () => {
    expect(sanitizeRankList([{ shortForm: 'EL' }])).toEqual([{ shortForm: 'EL', rank: 1 }]);
    expect(
      sanitizeRankList([
        { shortForm: 'C' },
        { shortForm: 'A', rank: 3 },
        { shortForm: 'B', rank: 3 },
        { shortForm: 'D', rank: 7 },
      ]),
    ).toEqual([
      { shortForm: 'A', rank: 1 },
      { shortForm: 'B', rank: 1 },
      { shortForm: 'D', rank: 2 },
      { shortForm: 'C', rank: 3 },
    ]);
  });
});

describe('sanitizeEinteilungRules', () => {
  const stored = {
    stages: [
      {
        funktion: 'Einsatzleiter',
        qualifications: [{ shortForm: 'KDT', rank: 1 }],
        oncePerFirecall: true,
        vehiclePreference: ['KDTF', ' ', 'KDTF', 'RLFA'],
        replaces: 'Gruppenkommandant',
      },
      { funktion: 'Maschinist', qualifications: [] },
      { funktion: 'Einsatzleiter', qualifications: [] },
      { funktion: 'Gruppenkommandant', qualifications: [], replaces: 'Gruppenkommandant' },
    ],
    vehicles: [
      {
        vehicleName: 'RLFA 3000/100',
        seats: 9,
        positions: [
          { funktion: 'Maschinist', qualifications: [{ shortForm: 'RLF' }] },
          { funktion: 'Gruppenkommandant', count: 0 },
          { funktion: 'Unbekannt' },
          { funktion: 'Maschinist', count: 25 },
        ],
      },
      { vehicleName: 'RLFA 3000/100', positions: [] },
      { vehicleName: 'TMB', positions: [], seats: 0, seatQualifications: [{ shortForm: 'KOR' }] },
    ],
  };

  it('verwirft doppelte Stufen und ein Ersetzen der eigenen Funktion', () => {
    const rules = sanitizeEinteilungRules(stored);
    expect(rules.stages.map((s) => s.funktion)).toEqual([
      'Einsatzleiter',
      'Maschinist',
      'Gruppenkommandant',
    ]);
    expect(rules.stages[0].vehiclePreference).toEqual(['KDTF', 'RLFA']);
    expect(rules.stages[2].replaces).toBeUndefined();
  });

  it('liest ein einzelnes „ersetzt" als Liste und bereinigt Listen', () => {
    const rules = sanitizeEinteilungRules(stored);
    expect(rules.stages[0].replaces).toEqual(['Gruppenkommandant']);
    const list = sanitizeEinteilungRules({
      stages: [
        {
          funktion: 'Einsatzleiter',
          qualifications: [],
          replaces: ['Zugskommandant', ' ', 'Einsatzleiter', 'Gruppenkommandant', 'Zugskommandant'],
        },
      ],
      vehicles: [],
    });
    expect(list.stages[0].replaces).toEqual(['Zugskommandant', 'Gruppenkommandant']);
  });

  it('verwirft Positionen ohne Stufe und ungültige Anzahlen', () => {
    const [rlfa, tmb] = sanitizeEinteilungRules(stored).vehicles;
    expect(rlfa.positions).toEqual([
      { funktion: 'Maschinist', qualifications: [{ shortForm: 'RLF', rank: 1 }] },
      { funktion: 'Gruppenkommandant' },
      { funktion: 'Maschinist' },
    ]);
    expect(rlfa.seats).toBe(9);
    expect(tmb.seats).toBeUndefined();
    expect(tmb.seatQualifications).toEqual([{ shortForm: 'KOR', rank: 1 }]);
  });

  it('nimmt je Fahrzeugname nur einen Eintrag', () => {
    expect(sanitizeEinteilungRules(stored).vehicles.map((v) => v.vehicleName)).toEqual([
      'RLFA 3000/100',
      'TMB',
    ]);
  });
});

describe('resolveEinteilungRules', () => {
  it('liefert ohne Dokument oder ohne Stufe keine Regeln', () => {
    expect(resolveEinteilungRules(undefined)).toBeUndefined();
    expect(resolveEinteilungRules({ stages: [], vehicles: [] })).toBeUndefined();
  });
});

describe('toStoredEinteilungRules', () => {
  it('enthält keine undefined-Felder', () => {
    const stored = toStoredEinteilungRules({
      stages: [{ funktion: 'Maschinist', qualifications: [{ shortForm: 'MA', rank: undefined }] }],
      vehicles: [],
    });
    expect(JSON.parse(JSON.stringify(stored))).toEqual(stored);
    expect(stored.stages[0].qualifications[0]).toEqual({ shortForm: 'MA', rank: 1 });
  });
});

describe('sanitizePersonRanks', () => {
  it('behält gültige Ränge mit getrimmtem Kürzel', () => {
    expect(sanitizePersonRanks({ RLF: 2, X: 0, ' TMB ': 1, Y: 'a' })).toEqual({ RLF: 2, TMB: 1 });
  });

  it('erlaubt Ränge bis 100, also auch über der Vorgabe', () => {
    expect(sanitizePersonRanks({ RLF: 70, TMB: 100, KDT: 101 })).toEqual({ RLF: 70, TMB: 100 });
  });

  it('liefert für Unsinn ein leeres Objekt', () => {
    expect(sanitizePersonRanks(undefined)).toEqual({});
    expect(sanitizePersonRanks([1, 2])).toEqual({});
  });
});

describe('toRankRows / fromRankRows', () => {
  it('sortiert nach Rang und erkennt gleichwertige Einträge', () => {
    expect(
      toRankRows([
        { shortForm: 'ZKDT', rank: 3 },
        { shortForm: 'KDT', rank: 1 },
        { shortForm: 'FM' },
        { shortForm: 'KDTSTV', rank: 3 },
      ]),
    ).toEqual([
      { shortForm: 'KDT', tied: false },
      { shortForm: 'ZKDT', tied: false },
      { shortForm: 'KDTSTV', tied: true },
      { shortForm: 'FM', tied: false },
    ]);
  });

  it('vergibt die Ränge dicht nach der Reihenfolge', () => {
    expect(
      fromRankRows([
        { shortForm: 'KDT', tied: false },
        { shortForm: 'ZKDT', tied: false },
        { shortForm: 'KDTSTV', tied: true },
        { shortForm: 'FM', tied: false },
      ]),
    ).toEqual([
      { shortForm: 'KDT', rank: 1 },
      { shortForm: 'ZKDT', rank: 2 },
      { shortForm: 'KDTSTV', rank: 2 },
      { shortForm: 'FM', rank: 3 },
    ]);
  });

  it('der erste Eintrag ist nie gleichwertig', () => {
    expect(fromRankRows([{ shortForm: 'GK', tied: true }])).toEqual([{ shortForm: 'GK', rank: 1 }]);
  });

  it('leere Liste bleibt leer', () => {
    expect(toRankRows([])).toEqual([]);
    expect(fromRankRows([])).toEqual([]);
  });
});

describe('dispatchOrders', () => {
  it('übernimmt eine frühere einzelne Reihenfolge als Regel für alle', () => {
    expect(
      sanitizeEinteilungRules({ stages: [], vehicles: [], vehicleOrder: [' RLFA ', '', 'RLFA', 'TLFA'] }),
    ).toEqual({
      stages: [],
      vehicles: [],
      dispatchOrders: [{ id: 'standard', name: 'Standard', levels: [], vehicles: ['RLFA', 'TLFA'] }],
    });
  });

  it('speichert keine Reihenfolge für den Vorschlag', () => {
    const rules = sanitizeEinteilungRules({
      stages: [],
      vehicles: [],
      dispatchOrders: [{ id: 'a', name: 'B3', levels: ['B3'], vehicles: ['RLFA'] }],
      vehicleOrder: ['TLFA'],
    });
    expect(rules).not.toHaveProperty('vehicleOrder');
    expect(rules.dispatchOrders).toEqual([{ id: 'a', name: 'B3', levels: ['B3'], vehicles: ['RLFA'] }]);
  });

  it('lässt leere Ausrückeordnungen weg', () => {
    expect(sanitizeEinteilungRules({ stages: [], vehicles: [], dispatchOrders: [] })).toEqual({
      stages: [],
      vehicles: [],
    });
  });

  it('setzt die Reihenfolge der gewählten Ausrückeordnung für den Vorschlag', () => {
    const rules = { stages: [], vehicles: [] };
    expect(withDispatchOrder(rules, { id: 'a', name: 'A', levels: [], vehicles: ['RLFA'] })).toEqual({
      stages: [],
      vehicles: [],
      vehicleOrder: ['RLFA'],
    });
    expect(withDispatchOrder(rules, undefined)).toBe(rules);
  });
});

describe('Stufen nur bei bestimmten Ausrückeordnungen', () => {
  const brand = { id: 'brand', name: 'Brand', levels: ['B1'], vehicles: ['TLFA'] };
  const technik = { id: 'technik', name: 'Technik', levels: ['T1'], vehicles: ['RLFA'] };
  const rules = {
    stages: [
      { funktion: 'gk', qualifications: [] },
      { funktion: 'ats', qualifications: [], dispatchOrderIds: ['brand'] },
    ],
    vehicles: [],
    dispatchOrders: [brand, technik],
  };

  it('liest die Ausrückeordnungen einer Stufe ohne Leerwerte und Dubletten', () => {
    const stage = sanitizeEinteilungRules({
      stages: [{ funktion: 'ats', qualifications: [], dispatchOrderIds: ['brand', ' ', 'brand', 3] }],
      vehicles: [],
    }).stages[0];
    expect(stage.dispatchOrderIds).toEqual(['brand']);
    expect(
      sanitizeEinteilungRules({ stages: [{ funktion: 'gk', qualifications: [] }], vehicles: [] })
        .stages[0],
    ).not.toHaveProperty('dispatchOrderIds');
  });

  it('lässt eine Stufe weg, die bei der gewählten Ausrückeordnung nicht gilt', () => {
    expect(withDispatchOrder(rules, technik).stages.map((s) => s.funktion)).toEqual(['gk']);
    expect(withDispatchOrder(rules, brand).stages.map((s) => s.funktion)).toEqual(['gk', 'ats']);
  });

  it('behält alle Stufen ohne gewählte Ausrückeordnung oder ohne deren ID', () => {
    expect(withDispatchOrder(rules, undefined).stages).toHaveLength(2);
    expect(withDispatchOrder(rules, { name: 'Technik', vehicles: ['RLFA'] }).stages).toHaveLength(2);
  });

  it('übergeht IDs gelöschter Ausrückeordnungen', () => {
    const stale = {
      ...rules,
      stages: [{ funktion: 'ats', qualifications: [], dispatchOrderIds: ['geloescht'] }],
    };
    expect(withDispatchOrder(stale, technik).stages).toHaveLength(1);
  });
});

describe('Anforderungen ohne Funktion', () => {
  it('liest eine Anforderung mit Namen und ohne EL-Felder', () => {
    const [stage] = sanitizeEinteilungRules({
      stages: [
        {
          funktion: 'anforderung:tech',
          requirement: ' Technik ',
          qualifications: [{ shortForm: 'TEC' }],
          oncePerFirecall: true,
          replaces: ['Gruppenkommandant'],
        },
      ],
      vehicles: [],
    }).stages;
    expect(stage).toEqual({
      funktion: 'anforderung:tech',
      requirement: 'Technik',
      qualifications: [{ shortForm: 'TEC', rank: 1 }],
    });
  });

  it('gibt einer Anforderung ohne Namen einen und ignoriert Namen an Funktionen', () => {
    const { stages } = sanitizeEinteilungRules({
      stages: [
        { funktion: 'anforderung:x', qualifications: [] },
        { funktion: 'Maschinist', requirement: 'Technik', qualifications: [] },
      ],
      vehicles: [],
    });
    expect(stages[0].requirement).toBe('Anforderung');
    expect(stages[1]).not.toHaveProperty('requirement');
  });

  it('liefert die Anforderungen als Funktionen für die Anzeige', () => {
    const defs = requirementFunktionen({
      stages: [
        { funktion: 'Maschinist', qualifications: [] },
        { funktion: 'anforderung:tech', requirement: 'Technik', qualifications: [] },
      ],
    });
    expect(defs).toEqual([
      expect.objectContaining({ id: 'anforderung:tech', name: 'Technik', shortForm: 'Technik' }),
    ]);
    expect(isRequirement('anforderung:tech')).toBe(true);
    expect(isRequirement('Maschinist')).toBe(false);
  });
});

describe('minCrew', () => {
  it('keeps a valid minimum crew and drops anything else', () => {
    const minCrewOf = (minCrew: unknown) =>
      sanitizeEinteilungRules({ stages: [], vehicles: [{ vehicleName: 'TLF', minCrew }] })
        .vehicles[0].minCrew;
    expect(minCrewOf(3)).toBe(3);
    expect(minCrewOf(0)).toBeUndefined();
    expect(minCrewOf('viele')).toBeUndefined();
  });
});
