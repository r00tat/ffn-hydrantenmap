import { describe, expect, it } from 'vitest';
import type { CrewAssignment, Fzg } from '../../components/firebase/firestore';
import type { FahrtenbuchPerson } from '../fahrtenbuch';
import type { EinteilungRules } from './einteilungRules';
import { buildProposalInput, overfilledVehicles, vehicleSeats } from './proposalInput';

const rules: EinteilungRules = {
  stages: [{ funktion: 'Maschinist', qualifications: [] }],
  vehicles: [{ vehicleName: 'RLFA', positions: [], seats: 9 }],
};

function assignment(id: string, recipientId: string, shortForms: string[]): CrewAssignment {
  return {
    id,
    recipientId,
    name: `Person ${id}`,
    vehicleId: null,
    vehicleName: '',
    funktion: 'Feuerwehrmann',
    qualifications: shortForms.map((shortForm, order) => ({
      id: shortForm,
      shortForm,
      name: shortForm,
      order,
      backgroundColor: '#000000',
      color: '#ffffff',
    })),
  };
}

const personal = [
  {
    name: 'Person a',
    active: true,
    blaulichtSmsRecipientId: 'bls-a',
    qualifikationRang: { RLF: 1 },
    createdAt: '',
    createdBy: '',
    updatedAt: '',
    updatedBy: '',
  },
] satisfies FahrtenbuchPerson[];

describe('buildProposalInput', () => {
  it('verbindet die Person über die BlaulichtSMS-ID mit ihrem Rang', () => {
    const input = buildProposalInput({
      persons: [assignment('a', 'bls-a', ['RLF'])],
      vehicles: [],
      personal,
      rules,
    });
    expect(input.persons[0]).toMatchObject({ id: 'a', qualifications: ['RLF'], personRanks: { RLF: 1 } });
  });

  it('verbindet über den Namen, wenn die ID des Alarms nicht passt (je Alarm neu)', () => {
    const input = buildProposalInput({
      persons: [{ ...assignment('x', 'alarm-uuid', ['RLF']), name: 'a Person' }],
      vehicles: [],
      personal,
      rules,
    });
    expect(input.persons[0].personRanks).toEqual({ RLF: 1 });
  });

  it('gibt Handeinträgen ohne BlaulichtSMS-ID keinen Rang', () => {
    const input = buildProposalInput({
      persons: [assignment('m', '', [])],
      vehicles: [],
      personal,
      rules,
    });
    expect(input.persons[0].personRanks).toEqual({});
  });
});

describe('buildProposalInput — Reserve', () => {
  const withReserve = [
    ...personal,
    { ...personal[0], name: 'Person r', blaulichtSmsRecipientId: 'bls-r', reserve: true },
  ] satisfies FahrtenbuchPerson[];

  it('zählt die Kürzel aus der Einsatzkarte wie die aus BlaulichtSMS, ohne Dubletten', () => {
    const input = buildProposalInput({
      persons: [assignment('a', 'bls-a', ['RLF'])],
      vehicles: [],
      personal: [{ ...personal[0], zusatzQualifikationen: ['TEC', 'RLF'] }],
      rules,
    });
    expect(input.persons[0].qualifications).toEqual(['RLF', 'TEC']);
  });

  it('teilt Reservisten nicht ein', () => {
    const input = buildProposalInput({
      persons: [assignment('a', 'bls-a', ['RLF']), assignment('r', 'bls-r', ['RLF'])],
      vehicles: [],
      personal: withReserve,
      rules,
    });
    expect(input.persons.map((p) => p.id)).toEqual(['a']);
  });

  it('lässt einen schon eingeteilten Reservisten stehen, er belegt seinen Platz', () => {
    const input = buildProposalInput({
      persons: [{ ...assignment('r', 'bls-r', ['RLF']), vehicleId: 'v1', vehicleName: 'RLFA' }],
      vehicles: [],
      personal: withReserve,
      rules,
    });
    expect(input.persons.map((p) => p.id)).toEqual(['r']);
  });
});

describe('vehicleSeats', () => {
  const fzg = (name: string, besatzung?: string) => ({ id: name, name, type: 'vehicle', besatzung }) as Fzg;

  it('nimmt die Sitzplätze aus den Regeln', () => {
    expect(vehicleSeats(fzg('RLFA'), rules)).toBe(9);
  });

  it('nimmt sonst die Stärke am Fahrzeug', () => {
    expect(vehicleSeats(fzg('KLF', '1:8'), rules)).toBe(9);
  });

  it('kennt ohne beides keine Sitzplätze', () => {
    expect(vehicleSeats(fzg('KLF'), rules)).toBeUndefined();
  });
});

describe('overfilledVehicles', () => {
  const rules: EinteilungRules = {
    stages: [],
    vehicles: [{ vehicleName: 'TLFA 4000', positions: [], seats: 2 }],
  };
  const crew = (vehicleId: string, n: number) =>
    Array.from({ length: n }, (_, i) => ({ vehicleId, id: `${vehicleId}-${i}` }));

  it('meldet Fahrzeuge mit mehr Personen als Sitzplätzen', () => {
    const vehicles = [{ id: 'v2', name: 'TLFA 4000', type: 'vehicle' }] as Fzg[];
    expect(overfilledVehicles(vehicles, crew('v2', 3), rules)).toEqual([
      { vehicleId: 'v2', name: 'TLFA 4000', count: 3, seats: 2 },
    ]);
  });

  it('lässt volle, aber nicht überfüllte Fahrzeuge aus', () => {
    const vehicles = [{ id: 'v2', name: 'TLFA 4000', type: 'vehicle' }] as Fzg[];
    expect(overfilledVehicles(vehicles, crew('v2', 2), rules)).toEqual([]);
  });

  it('nimmt ohne Regeln die Stärke am Fahrzeug', () => {
    const vehicles = [{ id: 'v1', name: 'KDTFA', type: 'vehicle', besatzung: '3' }] as Fzg[];
    expect(overfilledVehicles(vehicles, crew('v1', 5), undefined)).toEqual([
      { vehicleId: 'v1', name: 'KDTFA', count: 5, seats: 4 },
    ]);
  });

  it('warnt ohne bekannte Sitzzahl nie', () => {
    const vehicles = [{ id: 'v3', name: 'MTFA', type: 'vehicle' }] as Fzg[];
    expect(overfilledVehicles(vehicles, crew('v3', 12), rules)).toEqual([]);
  });
});
