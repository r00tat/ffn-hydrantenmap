import { describe, expect, it } from 'vitest';
import type { FahrtenbuchPerson } from '../fahrtenbuch';
import type { EinteilungRules } from './einteilungRules';
import type { AlarmSample } from './qualificationCatalog';
import { simulateProposal } from './simulateProposal';

const rules: EinteilungRules = {
  stages: [
    { funktion: 'Maschinist', qualifications: [{ shortForm: 'MA', rank: 1 }] },
    { funktion: 'Gruppenkommandant', qualifications: [{ shortForm: 'GK', rank: 1 }] },
  ],
  vehicles: [
    {
      vehicleName: 'TLFA',
      seats: 3,
      positions: [{ funktion: 'Maschinist' }, { funktion: 'Gruppenkommandant' }],
    },
  ],
};

const META = { createdAt: '', createdBy: '', updatedAt: '', updatedBy: '' };
const staff = (p: Partial<FahrtenbuchPerson> & { name: string }): FahrtenbuchPerson => ({
  active: true,
  ...META,
  ...p,
});

const sample: AlarmSample = {
  alarmId: 'a1',
  alarmDate: '2026-12-01T10:00:00Z',
  title: 'B1 Test',
  participants: [
    { recipientId: 'r1', name: 'Max Muster', shortForms: ['MA'] },
    { recipientId: 'r2', name: 'Erika Beispiel', shortForms: ['GK'] },
    { recipientId: 'r3', name: 'Hans Probe', shortForms: [] },
    { recipientId: 'r4', name: 'Rita Reserve', shortForms: ['GK'] },
    { recipientId: 'r5', name: 'Otto Übrig', shortForms: [] },
  ],
};

describe('simulateProposal', () => {
  it('besetzt erst die Positionen, dann die Sitzplätze, ohne Reserve', () => {
    const result = simulateProposal({
      sample,
      vehicleNames: ['TLFA'],
      personal: [
        staff({ name: 'Rita Reserve', reserve: true }),
        staff({ name: 'Erika Beispiel', qualifikationRang: { GK: 1 } }),
      ],
      rules,
    });

    expect(result.positions.assignments.map((a) => [a.personId, a.funktion])).toEqual([
      ['r1', 'Maschinist'],
      ['r2', 'Gruppenkommandant'],
    ]);
    expect(result.positions.assignments[1].reason).toMatchObject({ personRank: 1 });
    // Drei Sitze: zwei Positionen, ein freier Platz.
    expect(result.seats.assignments).toHaveLength(1);
    expect(result.reserve).toEqual(['Rita Reserve']);
    expect(result.unassigned.map((p) => p.name)).toHaveLength(1);
    expect(result.names.r1).toBe('Max Muster');
  });

  it('teilt ohne Fahrzeuge niemanden ein', () => {
    const result = simulateProposal({ sample, vehicleNames: [], personal: [], rules });
    expect(result.positions.assignments).toEqual([]);
    expect(result.seats.assignments).toEqual([]);
    expect(result.unassigned).toHaveLength(5);
  });

  it('zählt eine offene Position nur einmal, auch nach dem zweiten Druck', () => {
    const result = simulateProposal({
      sample: {
        ...sample,
        participants: [
          { recipientId: 'a', name: 'A', shortForms: ['ATS'] },
          { recipientId: 'b', name: 'B', shortForms: ['ATS'] },
          { recipientId: 'c', name: 'C', shortForms: ['ATS'] },
        ],
      },
      vehicleNames: ['RLFA'],
      personal: [],
      rules: {
        stages: [{ funktion: 'Atemschutzträger', qualifications: [{ shortForm: 'ATS', rank: 1 }] }],
        vehicles: [
          {
            vehicleName: 'RLFA',
            seats: 8,
            positions: [{ funktion: 'Atemschutzträger', count: 4 }],
          },
        ],
      },
    });
    expect(result.positions.assignments).toHaveLength(3);
    expect(result.open).toEqual([
      { vehicleName: 'RLFA', funktion: 'Atemschutzträger', kind: 'position' },
    ]);
  });
});
