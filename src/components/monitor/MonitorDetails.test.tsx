// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl as render } from '../../test-utils/intlRender';
import type { CrewAssignment, Firecall, Fzg } from '../firebase/firestore';

const state = vi.hoisted(() => ({
  firecall: {} as Partial<Firecall>,
  vehicles: [] as Partial<Fzg>[],
  crew: [] as CrewAssignment[],
}));

vi.mock('../../hooks/useFirecall', async () => {
  const { createContext: create } = await import('react');
  return {
    FirecallContext: create({
      get crewAssignments() {
        return state.crew;
      },
    }),
    useFirecall: () => state.firecall,
  };
});
vi.mock('../../hooks/useVehicles', () => ({ default: () => ({ vehicles: state.vehicles }) }));
vi.mock('../../hooks/useOwnFleet', async () => {
  const { ownFleet } = await import('../../common/vehicleGroups');
  return { default: () => ownFleet('Neusiedl am See', ['KDTFA', 'RLFA 3000/100', 'TB 23/12']) };
});
vi.mock('../../hooks/useFirecallLocations', () => ({ default: () => ({ locations: [] }) }));

const { default: MonitorDetails } = await import('./MonitorDetails');

const vehicle = (id: string, name: string): Partial<Fzg> => ({
  id,
  name,
  type: 'vehicle',
  fw: 'Neusiedl am See',
});

function headings() {
  // Überschrift „Name n Personen“; der Name ist ihr erster Textknoten.
  return screen
    .getAllByText(/^(KDTFA|RLFA 3000\/100|TB 23\/12)/)
    .map((el) => el.firstChild?.textContent);
}

beforeEach(() => {
  state.firecall = { id: 'fc1', name: 'Brand' };
  state.vehicles = [vehicle('v1', 'KDTFA'), vehicle('v2', 'RLFA 3000/100'), vehicle('v3', 'TB 23/12')];
  state.crew = [];
});

describe('MonitorDetails — Mannschaft', () => {
  it('ohne Ausrückeordnung in der Reihenfolge des Fuhrparks', () => {
    render(<MonitorDetails config={{ sections: ['crew'] } as never} />);
    expect(headings()).toEqual(['KDTFA', 'RLFA 3000/100', 'TB 23/12']);
  });

  it('reiht die Fahrzeuge nach der Ausrückeordnung am Einsatz', () => {
    state.firecall.dispatchOrder = {
      name: 'Brandeinsatz überörtlich',
      vehicles: ['TB 23/12', 'RLFA 3000/100'],
    };
    render(<MonitorDetails config={{ sections: ['crew'] } as never} />);
    expect(headings()).toEqual(['TB 23/12', 'RLFA 3000/100', 'KDTFA']);
  });
});
