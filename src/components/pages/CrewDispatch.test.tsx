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
  alarmsHook,
  state,
} = vi.hoisted(() => ({
  assignVehicle: vi.fn(async () => {}),
  updateFunktion: vi.fn(async () => {}),
  addManualPerson: vi.fn(),
  syncFromAlarms: vi.fn(),
  addFirecallItem: vi.fn(),
  updateFirecallItem: vi.fn(async () => {}),
  writeAccess: vi.fn(() => true),
  alarmsHook: vi.fn(),
  state: {
    crew: [] as CrewAssignment[],
    vehicles: [] as Fzg[],
    alarmIds: ['a1'] as string[],
    alarms: undefined as
      | { alarmId: string; recipients: { id: string; name: string; participation: string }[] }[]
      | undefined,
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
  useFirecall: () => ({
    id: 'fc1',
    name: 'Brand',
    group: 'ffnd',
    lat: 47,
    lng: 16,
    blaulichtSmsAlarmIds: state.alarmIds,
  }),
}));
vi.mock('../../hooks/useFirecallAlarms', () => ({ default: alarmsHook }));
vi.mock('../../hooks/useVehicles', () => ({
  default: () => ({ vehicles: state.vehicles }),
}));
vi.mock('../../hooks/useKostenersatzVehicles', () => ({
  useKostenersatzVehicles: () => ({
    vehicles: [{ name: 'KDTFA' }, { name: 'TLFA 4000' }, { name: 'RLFA 3000/100' }],
  }),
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
    source: 'alarm',
  };
}

const yes = (id: string, name: string) => ({ id, name, participation: 'yes' });
const no = (id: string, name: string) => ({ id, name, participation: 'no' });

beforeEach(() => {
  vi.clearAllMocks();
  writeAccess.mockReturnValue(true);
  state.vehicles = [
    { id: 'v1', name: 'KDTFA', type: 'vehicle' },
    { id: 'v2', name: 'TLFA 4000', type: 'vehicle' },
  ] as Fzg[];
  state.crew = [person('p1', 'Anna'), person('p2', 'Bert', 'v2')];
  state.alarmIds = ['a1'];
  state.alarms = [{ alarmId: 'a1', recipients: [yes('p1', 'Anna'), yes('p2', 'Bert')] }];
  alarmsHook.mockImplementation(() => state.alarms);
});

describe('CrewDispatch', () => {
  it('teilt eine Person per Schaltfläche einem aktiven Fahrzeug zu', () => {
    render(<CrewDispatch />);
    const annaRow = screen.getByText('Anna').closest('.MuiPaper-root')!;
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

  it('zeigt die Qualifikationen aus BlaulichtSMS an der Person', () => {
    state.crew = [
      {
        ...person('p1', 'Anna'),
        qualifications: [
          {
            id: 'f-bot',
            shortForm: 'BOT',
            name: 'Bootsführer',
            order: 1,
            backgroundColor: '#0000ff',
            color: '#ffffff',
          },
        ],
      },
    ];
    render(<CrewDispatch />);
    expect(screen.getByText('BOT')).toBeInTheDocument();
  });

  it('bietet FM nicht als Knopf an und setzt per zweitem Tipp darauf zurück', () => {
    state.crew = [{ ...person('p2', 'Bert', 'v2'), funktion: 'Maschinist' }];
    render(<CrewDispatch />);
    expect(
      screen.queryByRole('button', { name: 'Feuerwehrmann' }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Maschinist' }));
    expect(updateFunktion).toHaveBeenCalledWith('p2', 'Feuerwehrmann');
  });

  it('ordnet die Fahrzeuge wie das Besatzungs-Board: eigene vor fremden', () => {
    state.vehicles = [
      { id: 'v9', name: 'RTW', type: 'vehicle', fw: 'Rotes Kreuz' },
      { id: 'v2', name: 'TLFA 4000', type: 'vehicle' },
    ] as Fzg[];
    render(<CrewDispatch />);
    const annaRow = screen.getByText('Anna').closest('.MuiPaper-root')!;
    const labels = Array.from(annaRow.querySelectorAll('button')).map(
      (b) => b.textContent,
    );
    expect(labels).toEqual(['TLFA 4000', 'RTW']);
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

  it('zeigt nur Personen mit Zusage und bietet kein Nachtragen an', () => {
    state.crew = [
      person('p1', 'Anna'),
      person('p3', 'Carla'),
      { ...person('m1', 'Dora'), recipientId: 'manual-1', source: 'manual' },
    ];
    state.alarms = [
      { alarmId: 'a1', recipients: [yes('p1', 'Anna'), no('p3', 'Carla')] },
    ];
    render(<CrewDispatch />);
    expect(screen.getByText('Anna')).toBeInTheDocument();
    expect(screen.queryByText('Carla')).not.toBeInTheDocument();
    expect(screen.queryByText('Dora')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Person hinzufügen')).not.toBeInTheDocument();
  });

  it('zeigt nach Ablauf des Alarms die gespeicherten Zusagen', () => {
    state.crew = [
      person('p1', 'Anna'),
      { ...person('m1', 'Dora'), recipientId: 'manual-1', source: 'manual' },
    ];
    state.alarms = [];
    render(<CrewDispatch />);
    expect(screen.getByText('Anna')).toBeInTheDocument();
    expect(screen.queryByText('Dora')).not.toBeInTheDocument();
  });

  it('lädt die Zusagen alle 30 Sekunden nach', () => {
    render(<CrewDispatch />);
    expect(alarmsHook).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'fc1' }),
      { refreshMs: 30_000 },
    );
  });

  it('übernimmt eine neue Zusage in die Besatzung', () => {
    const { rerender } = render(<CrewDispatch />);
    expect(syncFromAlarms).toHaveBeenCalledTimes(1);
    rerender(<CrewDispatch />);
    expect(syncFromAlarms).toHaveBeenCalledTimes(1);

    state.alarms = [
      {
        alarmId: 'a1',
        recipients: [yes('p1', 'Anna'), yes('p2', 'Bert'), yes('p4', 'Emil')],
      },
    ];
    rerender(<CrewDispatch />);
    expect(syncFromAlarms).toHaveBeenCalledTimes(2);
  });

  it('weist auf einen Einsatz ohne BlaulichtSMS-Alarm hin', () => {
    state.alarmIds = [];
    state.alarms = undefined;
    render(<CrewDispatch />);
    expect(
      screen.getByText(/Der Einsatz hat keinen BlaulichtSMS-Alarm/),
    ).toBeInTheDocument();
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
