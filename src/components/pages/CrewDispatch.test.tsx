// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl as render } from '../../test-utils/intlRender';
import type { CrewAssignment, Fzg } from '../firebase/firestore';

const {
  assignVehicle,
  updateFunktion,
  addManualPerson,
  addPersonFromRecipient,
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
  addPersonFromRecipient: vi.fn(),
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
    addPersonFromRecipient,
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
vi.mock('../../hooks/useFahrtenbuchPersons', () => ({
  default: () => ({ persons: [], activePersons: [{ id: 'x1', name: 'Erik Eich' }] }),
}));
vi.mock('../../hooks/useCrewFunktionen', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../hooks/useCrewFunktionen')>();
  const { resolveCrewFunktionen } = await import('../../common/crewFunktionen');
  const all = resolveCrewFunktionen([
    { id: 'c-san', name: 'Sanitäter', shortForm: 'SAN' },
    { id: 'Zugskommandant', name: 'Zugskommandant', shortForm: 'ZK', hidden: true },
  ]);
  return {
    ...actual,
    default: () => ({
      all,
      get: (id: string) => all.find((f) => f.id === id)!,
      options: (current?: string) => all.filter((f) => !f.hidden || f.id === current),
    }),
  };
});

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
  localStorage.clear();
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

    // Das X sitzt im Fahrzeug-Chip statt als eigene große Schaltfläche.
    const vehicleChip = screen.getByText('TLFA 4000', { selector: '.MuiChip-label' });
    fireEvent.click(
      within(vehicleChip.closest('.MuiChip-root') as HTMLElement).getByLabelText(
        'Fahrzeug abnehmen',
      ),
    );
    expect(assignVehicle).toHaveBeenCalledWith('p2', null, '');
  });

  it('nimmt das Fahrzeug auch per Tipp auf den Fahrzeugnamen ab', () => {
    render(<CrewDispatch />);
    fireEvent.click(screen.getByText('TLFA 4000', { selector: '.MuiChip-label' }));
    expect(assignVehicle).toHaveBeenCalledWith('p2', null, '');
  });

  it('bietet die Funktionen der Gruppe an: eigene ja, ausgeblendete nicht', () => {
    render(<CrewDispatch />);
    const group = screen.getByRole('group', { name: 'Funktion' });
    const labels = Array.from(group.querySelectorAll('button')).map((b) => b.textContent);
    expect(labels[0]).toBe('SAN');
    expect(labels).toContain('MA');
    expect(labels).not.toContain('ZK');
    expect(labels).not.toContain('FM');
  });

  describe('Größe der Personenkarten', () => {
    const grid = () => screen.getByTestId('dispatch-persons');

    it('vergrößert und verkleinert nur die Personen und merkt sich das am Gerät', () => {
      const { unmount } = render(<CrewDispatch />);
      expect(screen.getByRole('button', { name: 'Größe zurücksetzen' })).toHaveTextContent('100 %');

      fireEvent.click(screen.getByRole('button', { name: 'Personen größer' }));
      fireEvent.click(screen.getByRole('button', { name: 'Personen größer' }));
      expect(grid()).toHaveStyle({ zoom: '1.2' });
      expect(screen.getByRole('button', { name: 'Größe zurücksetzen' })).toHaveTextContent('120 %');
      expect(localStorage.getItem('crewDispatch.personScale')).toBe('1.2');
      unmount();

      render(<CrewDispatch />);
      expect(grid()).toHaveStyle({ zoom: '1.2' });
      fireEvent.click(screen.getByRole('button', { name: 'Personen kleiner' }));
      expect(grid()).toHaveStyle({ zoom: '1.1' });
    });

    it('setzt per Tipp auf die Prozentzahl auf 100 % zurück', () => {
      localStorage.setItem('crewDispatch.personScale', '1.4');
      render(<CrewDispatch />);
      fireEvent.click(screen.getByRole('button', { name: 'Größe zurücksetzen' }));
      expect(grid()).toHaveStyle({ zoom: '1' });
      expect(localStorage.getItem('crewDispatch.personScale')).toBe('1');
    });

    it('bleibt zwischen 70 % und 160 % und verträgt kaputte Werte', () => {
      localStorage.setItem('crewDispatch.personScale', '1.6');
      const { unmount } = render(<CrewDispatch />);
      expect(screen.getByRole('button', { name: 'Personen größer' })).toBeDisabled();
      unmount();
      localStorage.setItem('crewDispatch.personScale', 'kaputt');
      render(<CrewDispatch />);
      expect(grid()).toHaveStyle({ zoom: '1' });
    });

    it('lässt die Fahrzeugspalte unverändert', () => {
      localStorage.setItem('crewDispatch.personScale', '1.3');
      render(<CrewDispatch />);
      expect(screen.getByTestId('vehicle-summary-v2').closest('[data-testid="dispatch-persons"]')).toBeNull();
    });
  });

  describe('Filter nach Qualifikation', () => {
    const q = (id: string, shortForm: string, order: number) => ({
      id,
      shortForm,
      name: shortForm,
      order,
      backgroundColor: '#000',
      color: '#fff',
    });
    const card = (name: string) => screen.getByText(name).closest('.MuiPaper-root')!;
    const names = () =>
      Array.from(document.querySelectorAll('[data-testid="person-name"]')).map(
        (el) => el.textContent,
      );

    beforeEach(() => {
      state.crew = [
        { ...person('p1', 'Anna'), qualifications: [q('q2', 'RLF', 2)] },
        { ...person('p2', 'Bert'), qualifications: [q('q1', 'ATS', 1), q('q2', 'RLF', 2)] },
        person('p3', 'Carl'),
      ];
      state.alarms = [
        {
          alarmId: 'a1',
          recipients: [yes('p1', 'Anna'), yes('p2', 'Bert'), yes('p3', 'Carl')],
        },
      ];
    });

    it('bietet die Qualifikationen der Zusagen in der Reihenfolge von BlaulichtSMS an', () => {
      render(<CrewDispatch />);
      const bar = screen.getByRole('group', { name: 'Filter' });
      expect(within(bar).getAllByRole('button').map((b) => b.textContent)).toEqual([
        'Alle',
        'ATS',
        'RLF',
      ]);
    });

    it('blendet Personen ohne die Qualifikation ab, ohne sie zu verschieben', () => {
      render(<CrewDispatch />);
      const before = names();
      expect(before).toEqual(['Anna', 'Bert', 'Carl']);
      const bar = screen.getByRole('group', { name: 'Filter' });

      fireEvent.click(within(bar).getByRole('button', { name: 'ATS' }));
      expect(card('Bert')).not.toHaveAttribute('data-dimmed');
      expect(card('Anna')).toHaveAttribute('data-dimmed', 'true');
      expect(card('Carl')).toHaveAttribute('data-dimmed', 'true');
      expect(names()).toEqual(before);

      // Mehrere Filter: wer eine davon hat, bleibt hervorgehoben.
      fireEvent.click(within(bar).getByRole('button', { name: 'RLF' }));
      expect(card('Anna')).not.toHaveAttribute('data-dimmed');
      expect(card('Carl')).toHaveAttribute('data-dimmed', 'true');

      fireEvent.click(within(bar).getByRole('button', { name: 'Alle' }));
      expect(card('Carl')).not.toHaveAttribute('data-dimmed');
    });

    it('hält die Zeile der Qualifikationen auch ohne welche frei', () => {
      render(<CrewDispatch />);
      expect(within(card('Carl') as HTMLElement).getByTestId('qualification-row')).toBeInTheDocument();
    });

    it('zeigt keine Filterleiste ohne Qualifikationen', () => {
      state.crew = [person('p1', 'Anna')];
      render(<CrewDispatch />);
      expect(screen.queryByRole('group', { name: 'Filter' })).not.toBeInTheDocument();
    });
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
    const annaCard = screen.getByText('Anna').closest('.MuiPaper-root') as HTMLElement;
    expect(within(annaCard).getByText('BOT')).toBeInTheDocument();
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

  it('zeigt am aktiven Fahrzeug die Personenzahl und ob GK, MA und ATS besetzt sind', () => {
    state.crew = [
      { ...person('p1', 'Anna', 'v2'), funktion: 'Gruppenkommandant' },
      { ...person('p2', 'Bert', 'v2'), funktion: 'Atemschutzträger' },
      person('p3', 'Carl', 'v2'),
    ];
    state.alarms = [
      { alarmId: 'a1', recipients: [yes('p1', 'Anna'), yes('p2', 'Bert'), yes('p3', 'Carl')] },
    ];
    render(<CrewDispatch />);
    const summary = screen.getByTestId('vehicle-summary-v2');
    expect(within(summary).getByTestId('vehicle-crew-count')).toHaveTextContent('3');
    const marker = (shortForm: string) =>
      within(summary).getByText(shortForm).closest('[data-present]');
    expect(marker('GK')).toHaveAttribute('data-present', 'true');
    expect(marker('ATS')).toHaveAttribute('data-present', 'true');
    expect(marker('MA')).toHaveAttribute('data-present', 'false');
    expect(within(summary).queryByText(/×/)).not.toBeInTheDocument();
    // Ein leeres aktives Fahrzeug zeigt 0.
    expect(
      within(screen.getByTestId('vehicle-summary-v1')).getByTestId('vehicle-crew-count'),
    ).toHaveTextContent('0');
  });

  it('zählt mehrfach besetzte Funktionen am Fahrzeug, etwa 2× ATS', () => {
    state.crew = [
      { ...person('p1', 'Anna', 'v2'), funktion: 'Atemschutzträger' },
      { ...person('p2', 'Bert', 'v2'), funktion: 'Atemschutzträger' },
    ];
    render(<CrewDispatch />);
    expect(within(screen.getByTestId('vehicle-summary-v2')).getByText('2× ATS')).toBeInTheDocument();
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

  it('zeigt Zusagen und nachgetragene Personen, keine Absagen', () => {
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
    expect(screen.getByText('Dora')).toBeInTheDocument();
  });

  it('trägt Personen über die Suche nach: Absage aus dem Alarm oder Personenliste', () => {
    state.alarms = [
      {
        alarmId: 'a1',
        recipients: [yes('p1', 'Anna'), yes('p2', 'Bert'), no('p3', 'Carla')],
      },
    ];
    render(<CrewDispatch />);
    const input = screen.getByLabelText('Person hinzufügen');
    fireEvent.change(input, { target: { value: 'Carla' } });
    fireEvent.click(screen.getByRole('option', { name: /Carla/ }));
    expect(addPersonFromRecipient).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'p3', name: 'Carla' }),
    );

    fireEvent.change(input, { target: { value: 'Erik' } });
    fireEvent.click(screen.getByRole('option', { name: /Erik Eich/ }));
    expect(addManualPerson).toHaveBeenCalledWith('Erik Eich');
  });

  it('zeigt nach Ablauf des Alarms die gespeicherten Zusagen und Nachgetragenen', () => {
    state.crew = [
      person('p1', 'Anna'),
      { ...person('m1', 'Dora'), recipientId: 'manual-1', source: 'manual' },
    ];
    state.alarms = [];
    render(<CrewDispatch />);
    expect(screen.getByText('Anna')).toBeInTheDocument();
    expect(screen.getByText('Dora')).toBeInTheDocument();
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
