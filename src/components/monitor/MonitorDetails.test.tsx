// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { screen, within } from '@testing-library/react';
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

  it('setzt je Fahrzeug eine Überschrift wie in der Einteilung, „ohne Fahrzeug“ abgesetzt', () => {
    state.crew = [
      { id: 'p1', recipientId: 'p1', name: 'p1', vehicleId: null, vehicleName: '' } as CrewAssignment,
    ];
    render(<MonitorDetails config={{ sections: ['crew'] } as never} />);
    const groups = screen.getAllByTestId('monitor-vehicle-group');
    expect(
      groups.map((g) => within(g).getByRole('heading', { level: 3 }).getAttribute('data-unassigned')),
    ).toEqual(['false', 'false', 'false', 'true']);
    expect(
      groups.map((g) => within(g).getByTestId('group-name').textContent),
    ).toEqual(['KDTFA', 'RLFA 3000/100', 'TB 23/12', expect.any(String)]);
  });

  describe('Personenzahl und Funktionen neben dem Fahrzeug', () => {
    const member = (id: string, vehicleId: string | null, funktion: string) =>
      ({ id, recipientId: id, name: id, vehicleId, vehicleName: '', funktion }) as CrewAssignment;
    const markers = (testId: string) =>
      [...screen.getByTestId(testId).querySelectorAll('[data-present]')].map((m) => [
        m.textContent,
        m.getAttribute('data-present'),
      ]);

    it('zeigt Icon, Zahl und besetzte wie offene Funktionen', () => {
      state.crew = [member('p1', 'v1', 'Gruppenkommandant'), member('p2', 'v1', 'Feuerwehrmann')];
      render(<MonitorDetails config={{ sections: ['crew'] } as never} />);
      const summary = within(screen.getByTestId('vehicle-summary-v1'));
      expect(summary.getByTestId('PersonIcon')).toBeInTheDocument();
      expect(summary.getByTestId('vehicle-crew-count')).toHaveTextContent('2');
      expect(summary.queryByTestId('vehicle-seats')).not.toBeInTheDocument();
      expect(markers('vehicle-summary-v1')).toEqual([
        ['GK', 'true'],
        ['MA', 'false'],
        ['ATS', 'false'],
      ]);
    });

    it('nimmt Sitzplätze und ersetzte Funktionen aus der Sitzung', () => {
      state.crew = [member('p1', 'v1', 'Einsatzleiter'), member('p2', 'v1', 'Maschinist')];
      render(
        <MonitorDetails
          config={{ sections: ['crew'] } as never}
          crewDisplay={{
            replacedBy: { Gruppenkommandant: ['Einsatzleiter'] },
            vehicles: [{ vehicleName: 'KDTFA', seats: 1 }],
          }}
        />,
      );
      expect(screen.getByTestId('vehicle-summary-v1')).toHaveAttribute('data-overfilled', 'true');
      expect(screen.getByTestId('vehicle-seats')).toHaveTextContent('/1');
      expect(markers('vehicle-summary-v1')).toEqual([
        ['EL', 'true'],
        ['MA', 'true'],
        ['ATS', 'false'],
      ]);
    });

    it('zeigt nur die Funktionen offen, die das Fahrzeug laut Regel vorsieht', () => {
      state.crew = [member('p1', 'v1', 'Einsatzleiter')];
      render(
        <MonitorDetails
          config={{ sections: ['crew'] } as never}
          crewDisplay={{
            replacedBy: { Gruppenkommandant: ['Einsatzleiter'] },
            vehicles: [],
            funktionen: { KDTFA: ['Einsatzleiter'] },
          }}
        />,
      );
      expect(markers('vehicle-summary-v1')).toEqual([['EL', 'true']]);
    });

    it('zeigt ohne Fahrzeug und bei Anhängern keine offenen Funktionen', () => {
      state.vehicles = [{ ...vehicle('v1', 'Anhänger'), kategorie: 'anhaenger' }];
      state.crew = [member('p1', null, 'Feuerwehrmann')];
      render(<MonitorDetails config={{ sections: ['crew'] } as never} />);
      expect(markers('vehicle-summary-v1')).toEqual([]);
      expect(markers('vehicle-summary-none')).toEqual([]);
      expect(
        within(screen.getByTestId('vehicle-summary-none')).getByTestId('vehicle-crew-count'),
      ).toHaveTextContent('1');
    });
  });

  describe('Funktionen der Eingeteilten ausblenden', () => {
    const ats = {
      id: 'q-ats',
      shortForm: 'ATS',
      name: 'Atemschutz',
      order: 1,
      backgroundColor: '#000',
      color: '#fff',
    };
    const member = (id: string, vehicleId: string | null, funktion: string) =>
      ({
        id,
        recipientId: id,
        name: id,
        vehicleId,
        vehicleName: '',
        funktion,
        qualifications: [ats],
      }) as CrewAssignment;
    const cardOf = (name: string) => screen.getByText(name).closest('[data-testid="crew-card"]')!;

    it('zeigt Funktion und Qualifikationen an der Person ohne den Schalter', () => {
      state.crew = [member('p1', 'v1', 'Gruppenkommandant')];
      render(<MonitorDetails config={{ sections: ['crew'] } as never} />);
      const card = within(cardOf('p1') as HTMLElement);
      expect(card.getByText('GK')).toBeInTheDocument();
      expect(card.getByText('ATS')).toBeInTheDocument();
    });

    it('blendet die Qualifikationen eingeteilter Personen aus, die Funktion bleibt', () => {
      state.crew = [member('p1', 'v1', 'Gruppenkommandant'), member('p2', null, 'Feuerwehrmann')];
      render(
        <MonitorDetails config={{ sections: ['crew'], hideCrewQualifications: true } as never} />,
      );
      const card = within(cardOf('p1') as HTMLElement);
      expect(card.getByText('GK')).toBeInTheDocument();
      expect(card.queryByText('ATS')).not.toBeInTheDocument();
      // Ohne Fahrzeug noch nicht eingeteilt: Qualifikationen helfen beim Einteilen.
      expect(within(cardOf('p2') as HTMLElement).getByText('ATS')).toBeInTheDocument();
    });
  });
});

