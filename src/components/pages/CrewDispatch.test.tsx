// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl as render } from '../../test-utils/intlRender';
import type { CrewAssignment, Fzg } from '../firebase/firestore';

const {
  assignVehicle,
  updateFunktion,
  addManualPerson,
  syncFromAlarms,
  addFirecallItem,
  updateFirecallItem,
  writeAccess,
  state,
} = vi.hoisted(() => ({
  assignVehicle: vi.fn(async () => {}),
  updateFunktion: vi.fn(async () => {}),
  addManualPerson: vi.fn(),
  syncFromAlarms: vi.fn(),
  addFirecallItem: vi.fn(),
  updateFirecallItem: vi.fn(async () => {}),
  writeAccess: vi.fn(() => true),
  state: {
    crew: [] as CrewAssignment[],
    vehicles: [] as Fzg[],
  },
}));

vi.mock('../../hooks/useCrewAssignments', () => ({
  default: () => ({
    crewAssignments: state.crew,
    syncFromAlarms,
    addManualPerson,
    assignVehicle,
    updateFunktion,
  }),
}));
vi.mock('../../hooks/useFirecall', () => ({
  useFirecall: () => ({ id: 'fc1', name: 'Brand', group: 'ffnd', lat: 47, lng: 16 }),
}));
vi.mock('../../hooks/useFirecallAlarms', () => ({ default: () => undefined }));
vi.mock('../../hooks/useVehicles', () => ({
  default: () => ({ vehicles: state.vehicles }),
}));
vi.mock('../../hooks/useKostenersatzVehicles', () => ({
  useKostenersatzVehicles: () => ({
    vehicles: [{ name: 'KDTFA' }, { name: 'TLFA 4000' }, { name: 'RLFA 3000/100' }],
  }),
}));
vi.mock('../../hooks/useFahrtenbuchPersons', () => ({
  default: () => ({ activePersons: [] }),
}));
vi.mock('../../hooks/useFirecallItemAdd', () => ({ default: () => addFirecallItem }));
vi.mock('../../hooks/useFirecallItemUpdate', () => ({
  default: () => updateFirecallItem,
}));
vi.mock('../../hooks/useFirecallWriteAccess', () => ({ default: writeAccess }));

const { default: CrewDispatch } = await import('./CrewDispatch');

function person(
  id: string,
  name: string,
  vehicleId: string | null = null,
): CrewAssignment {
  return {
    id,
    recipientId: id,
    name,
    vehicleId,
    vehicleName: '',
    funktion: 'Feuerwehrmann',
    source: 'manual',
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  writeAccess.mockReturnValue(true);
  state.vehicles = [
    { id: 'v1', name: 'KDTFA', type: 'vehicle' },
    { id: 'v2', name: 'TLFA 4000', type: 'vehicle' },
  ] as Fzg[];
  state.crew = [person('p1', 'Anna'), person('p2', 'Bert', 'v2')];
});

describe('CrewDispatch', () => {
  it('teilt eine Person per Schaltfläche einem aktiven Fahrzeug zu', () => {
    render(<CrewDispatch />);
    const annaRow = screen.getByText('Anna').closest('div')!;
    fireEvent.click(
      Array.from(annaRow.querySelectorAll('button')).find(
        (b) => b.textContent === 'TLFA 4000',
      )!,
    );
    expect(assignVehicle).toHaveBeenCalledWith('p1', 'v2', 'TLFA 4000');
  });

  it('setzt nach der Zuordnung die Funktion und nimmt das Fahrzeug wieder ab', () => {
    render(<CrewDispatch />);
    fireEvent.click(screen.getByRole('button', { name: 'Maschinist' }));
    expect(updateFunktion).toHaveBeenCalledWith('p2', 'Maschinist');

    fireEvent.click(screen.getByRole('button', { name: 'Fahrzeug abnehmen' }));
    expect(assignVehicle).toHaveBeenCalledWith('p2', null, '');
  });

  it('aktiviert ein Fahrzeug aus dem Katalog', () => {
    render(<CrewDispatch />);
    fireEvent.click(screen.getByRole('button', { name: 'RLFA 3000/100' }));
    expect(addFirecallItem).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'vehicle', name: 'RLFA 3000/100' }),
    );
  });

  it('fragt vor dem Herausnehmen nach und behält die Mannschaft', async () => {
    render(<CrewDispatch />);
    // Rechte Spalte: das aktive TLFA (die Zeile von Anna hat einen gleich
    // beschrifteten Knopf, der steht weiter oben).
    const buttons = screen.getAllByRole('button', { name: 'TLFA 4000' });
    fireEvent.click(buttons[buttons.length - 1]);
    fireEvent.click(await screen.findByRole('button', { name: 'Herausnehmen' }));
    await vi.waitFor(() =>
      expect(updateFirecallItem).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'v2', deleted: true }),
      ),
    );
    expect(assignVehicle).toHaveBeenCalledWith('p2', null, '');
  });

  it('zeigt ohne Schreibrecht nur an', () => {
    writeAccess.mockReturnValue(false);
    render(<CrewDispatch />);
    expect(screen.getByText('Nur Lesezugriff auf diesen Einsatz.')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Fahrzeug abnehmen' }),
    ).not.toBeInTheDocument();
  });
});
