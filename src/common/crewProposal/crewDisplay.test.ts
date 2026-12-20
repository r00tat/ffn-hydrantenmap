import { describe, expect, it } from 'vitest';
import { crewDisplayRules, replacedByFunktion, vehicleFunktionen } from './crewDisplay';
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
  it('gibt nur Ersetzungen, bekannte Sitzplätze und vorgesehene Funktionen heraus', () => {
    expect(crewDisplayRules(rules)).toEqual({
      replacedBy: replacedByFunktion(rules),
      vehicles: [{ vehicleName: 'KDTFA', seats: 5 }],
      funktionen: vehicleFunktionen(rules),
    });
  });
});

describe('vehicleFunktionen', () => {
  // Wie bei der FF Neusiedl: EL einmal je Einsatz mit KDTFA im Vorzug, SRF
  // und WLF nur mit Maschinist, KDTFA ganz ohne Position.
  const ffRules = sanitizeEinteilungRules({
    stages: [
      {
        funktion: 'Einsatzleiter',
        oncePerFirecall: true,
        vehiclePreference: ['KDTFA', 'RLFA 3000/100'],
        replaces: ['Gruppenkommandant'],
        qualifications: [{ shortForm: 'EL', rank: 1 }],
      },
      { funktion: 'Gruppenkommandant', qualifications: [{ shortForm: 'GK', rank: 1 }] },
      { funktion: 'Maschinist', qualifications: [{ shortForm: 'RLF', rank: 1 }] },
      { funktion: 'Atemschutzträger', qualifications: [{ shortForm: 'ATS', rank: 1 }] },
    ],
    vehicles: [
      { vehicleName: 'KDTFA', positions: [], seats: 3 },
      {
        vehicleName: 'RLFA 3000/100',
        positions: [
          { funktion: 'Gruppenkommandant' },
          { funktion: 'Maschinist' },
          { funktion: 'Atemschutzträger', count: 4 },
        ],
      },
      { vehicleName: 'SRF', positions: [{ funktion: 'Maschinist' }] },
      { vehicleName: 'TLFA 4000', positions: [{ funktion: 'Gruppenkommandant' }] },
    ],
  });

  it('nimmt die Positionen des Fahrzeugs', () => {
    expect(vehicleFunktionen(ffRules).SRF).toEqual(['Maschinist']);
  });

  it('nimmt die Einmal-Funktion für die Fahrzeuge ihres Vorzugs', () => {
    expect(vehicleFunktionen(ffRules).KDTFA).toEqual(['Einsatzleiter']);
    // Am RLFA kommt der EL einmal: Er steht im Vorzug und ersetzt den GK.
    expect(vehicleFunktionen(ffRules)['RLFA 3000/100']).toEqual([
      'Gruppenkommandant',
      'Einsatzleiter',
      'Maschinist',
      'Atemschutzträger',
    ]);
  });

  it('nimmt die ersetzende Funktion dazu, wo die ersetzte vorgesehen ist', () => {
    expect(vehicleFunktionen(ffRules)['TLFA 4000']).toEqual([
      'Gruppenkommandant',
      'Einsatzleiter',
    ]);
  });

  it('nimmt Ersetzungen auch über mehrere Stufen', () => {
    // EL ersetzt ZK, ZK ersetzt GK: Wo ein GK vorgesehen ist, passen beide.
    const chained = sanitizeEinteilungRules({
      stages: [
        { funktion: 'Einsatzleiter', replaces: ['Zugskommandant'], qualifications: [] },
        { funktion: 'Zugskommandant', replaces: ['Gruppenkommandant'], qualifications: [] },
        { funktion: 'Gruppenkommandant', qualifications: [] },
      ],
      vehicles: [{ vehicleName: 'TLFA 4000', positions: [{ funktion: 'Gruppenkommandant' }] }],
    });
    expect(vehicleFunktionen(chained)['TLFA 4000']).toEqual([
      'Gruppenkommandant',
      'Zugskommandant',
      'Einsatzleiter',
    ]);
  });

  it('erlaubt eine Einmal-Funktion ohne Vorzug auf jedem Fahrzeug mit Regel', () => {
    const anywhere = sanitizeEinteilungRules({
      stages: [
        { funktion: 'Einsatzleiter', oncePerFirecall: true, qualifications: [] },
        { funktion: 'Maschinist', qualifications: [] },
      ],
      vehicles: [{ vehicleName: 'SRF', positions: [{ funktion: 'Maschinist' }] }],
    });
    expect(vehicleFunktionen(anywhere).SRF).toEqual(['Maschinist', 'Einsatzleiter']);
  });

  it('lässt Fahrzeuge ohne Regel weg: dort ist alles erlaubt', () => {
    expect(vehicleFunktionen(ffRules).MTFA).toBeUndefined();
    expect(vehicleFunktionen(undefined)).toEqual({});
  });
});
