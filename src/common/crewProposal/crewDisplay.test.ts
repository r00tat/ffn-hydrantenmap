import { describe, expect, it } from 'vitest';
import { crewDisplayRules, replacedByFunktion } from './crewDisplay';
import { sanitizeEinteilungRules } from './einteilungRules';

const rules = sanitizeEinteilungRules({
  stages: [
    {
      funktion: 'Einsatzleiter',
      replaces: ['Zugskommandant', 'Gruppenkommandant'],
      qualifications: [{ shortForm: 'EL', rank: 1 }],
    },
    {
      funktion: 'Zugskommandant',
      replaces: ['Gruppenkommandant'],
      qualifications: [{ shortForm: 'ZK', rank: 1 }],
    },
  ],
  vehicles: [
    { vehicleName: 'KDTFA', positions: [], seats: 5 },
    { vehicleName: 'TLFA 4000', positions: [{ funktion: 'Maschinist', count: 1 }] },
  ],
  hiddenRecipients: ['Tablet Halle'],
});

describe('replacedByFunktion', () => {
  it('nennt je ersetzter Funktion die ersetzenden', () => {
    expect(replacedByFunktion(rules)).toEqual({
      Zugskommandant: ['Einsatzleiter'],
      Gruppenkommandant: ['Einsatzleiter', 'Zugskommandant'],
    });
    expect(replacedByFunktion(undefined)).toEqual({});
  });
});

describe('crewDisplayRules', () => {
  it('gibt nur Ersetzungen und bekannte Sitzplätze heraus', () => {
    expect(crewDisplayRules(rules)).toEqual({
      replacedBy: replacedByFunktion(rules),
      vehicles: [{ vehicleName: 'KDTFA', seats: 5 }],
    });
  });
});
