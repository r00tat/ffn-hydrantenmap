// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, fireEvent, screen, within } from '@testing-library/react';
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
  updateAssignment,
  updateAssignments,
  showSnackbar,
  rulesState,
  catalogState,
  persistDispatchOrder,
  state,
} = vi.hoisted(() => ({
  persistDispatchOrder: vi.fn(),
  assignVehicle: vi.fn(async () => {}),
  updateFunktion: vi.fn(async () => {}),
  addManualPerson: vi.fn(),
  addPersonFromRecipient: vi.fn(),
  syncFromAlarms: vi.fn(),
  addFirecallItem: vi.fn(),
  updateFirecallItem: vi.fn(async () => {}),
  writeAccess: vi.fn(() => true),
  alarmsHook: vi.fn(),
  updateAssignment: vi.fn(async (_id: string, _change: unknown) => {}),
  // Ein Batch für viele; die Tests prüfen die einzelnen Änderungen weiter über
  // `updateAssignment`.
  updateAssignments: vi.fn((_changes: { id: string; change: unknown }[]) => {}),
  showSnackbar: vi.fn(),
  rulesState: { rules: undefined as unknown },
  // Kürzel aus dem aktuellen BlaulichtSMS-Stand, je Name (`useCrewQualifications`).
  catalogState: { byName: {} as Record<string, unknown> },
  state: {
    crew: [] as CrewAssignment[],
    vehicles: [] as Fzg[],
    synced: false,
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
    updateAssignment,
    updateAssignments: (changes: { id: string; change: unknown }[]) => {
      updateAssignments(changes);
      changes.forEach((c) => updateAssignment(c.id, c.change));
    },
  }),
}));
vi.mock('./usePersistDispatchOrder', () => ({ default: persistDispatchOrder }));
vi.mock('../../hooks/useCrewQualifications', () => ({
  default: () => catalogState.byName,
}));
vi.mock('../../hooks/useEinteilungRules', () => ({
  default: () => ({ rules: rulesState.rules, loaded: true }),
}));
vi.mock('../providers/SnackbarProvider', () => ({ useSnackbar: () => showSnackbar }));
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
vi.mock('../../hooks/useFahrtenbuchGroupStandort', () => ({
  default: () => ({ standort: { lat: 47.9484, lng: 16.8484 }, configured: true }),
}));
vi.mock('../../hooks/useGroupServiceArea', () => ({ default: () => undefined }));
vi.mock('../../hooks/useVehicles', () => ({
  default: () => ({ vehicles: state.vehicles, synced: state.synced }),
}));
vi.mock('../../hooks/useKostenersatzVehicles', () => ({
  useKostenersatzVehicles: () => ({
    vehicles: [
      { name: 'KDTFA' },
      { name: 'TLFA 4000' },
      { name: 'RLFA 3000/100' },
      { name: 'Mulde', kategorie: 'aufbau' },
    ],
  }),
}));
vi.mock('../../hooks/useFirecallItemAdd', () => ({ default: () => addFirecallItem }));
vi.mock('../../hooks/useFirecallItemUpdate', () => ({
  default: () => updateFirecallItem,
}));
vi.mock('../../hooks/useFirecallWriteAccess', () => ({ default: writeAccess }));
// Stabil wie der echte Hook (useMemo), sonst rechnet jede Darstellung neu.
const personalState = vi.hoisted(() => ({
  value: { persons: [], activePersons: [{ id: 'x1', name: 'Erik Eich' }] } as {
    persons: unknown[];
    activePersons: { id: string; name: string; zusatzQualifikationen?: string[] }[];
  },
}));
vi.mock('../../hooks/useFahrtenbuchPersons', () => ({ default: () => personalState.value }));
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
  // Knapp 1: Fisher-Yates tauscht nichts, Gleichstände gehen nach Namen.
  vi.spyOn(Math, 'random').mockReturnValue(0.999);
  writeAccess.mockReturnValue(true);
  state.vehicles = [
    { id: 'v1', name: 'KDTFA', type: 'vehicle' },
    { id: 'v2', name: 'TLFA 4000', type: 'vehicle' },
  ] as Fzg[];
  state.crew = [person('p1', 'Anna'), person('p2', 'Bert', 'v2')];
  state.synced = false;
  state.alarmIds = ['a1'];
  state.alarms = [{ alarmId: 'a1', recipients: [yes('p1', 'Anna'), yes('p2', 'Bert')] }];
  alarmsHook.mockImplementation(() => state.alarms);
  rulesState.rules = undefined;
  catalogState.byName = {};
});

describe('CrewDispatch', () => {
  it('uses the alarms of the dashboard and no own title when embedded', () => {
    render(<CrewDispatch embedded alarms={state.alarms as never} />);
    expect(alarmsHook.mock.calls.every(([firecall]) => firecall === undefined)).toBe(true);
    expect(screen.queryByRole('heading', { name: 'Fahrzeugeinteilung' })).toBeNull();
    expect(screen.getAllByTestId('dispatch-person')).toHaveLength(2);
  });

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
    expect(updateAssignment).toHaveBeenCalledWith('p2', {
      vehicleId: null,
      vehicleName: '',
      funktion: 'Feuerwehrmann',
    });
    expect(assignVehicle).not.toHaveBeenCalledWith('p2', null, '');
  });

  it('nimmt das Fahrzeug auch per Tipp auf den Fahrzeugnamen ab', () => {
    render(<CrewDispatch />);
    fireEvent.click(screen.getByText('TLFA 4000', { selector: '.MuiChip-label' }));
    expect(updateAssignment).toHaveBeenCalledWith('p2', {
      vehicleId: null,
      vehicleName: '',
      funktion: 'Feuerwehrmann',
    });
    expect(assignVehicle).not.toHaveBeenCalledWith('p2', null, '');
  });

  describe('Ansicht nach Fahrzeug', () => {
    beforeEach(() => {
      state.crew = [
        person('p1', 'Anna'),
        person('p2', 'Bert', 'v2'),
        { ...person('p3', 'Carla', 'v2'), funktion: 'Gruppenkommandant' },
        person('p4', 'Dora', 'v1'),
      ];
      state.alarms = [
        {
          alarmId: 'a1',
          recipients: [yes('p1', 'Anna'), yes('p2', 'Bert'), yes('p3', 'Carla'), yes('p4', 'Dora')],
        },
      ];
    });

    function cardNames() {
      return screen
        .getAllByTestId('dispatch-person')
        .map((card) => card.getAttribute('data-name'));
    }

    it('zeigt die Personen immer nach Fahrzeug, ohne Umschalter', () => {
      render(<CrewDispatch />);
      expect(screen.queryByRole('group', { name: 'Ansicht' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Personen' })).not.toBeInTheDocument();
      expect(screen.getAllByTestId('dispatch-group')).toHaveLength(3);
    });

    it('gruppiert nach Fahrzeug wie am Monitor, Führung zuerst, ohne Fahrzeug am Ende', () => {
      render(<CrewDispatch />);
      expect(cardNames()).toEqual(['Dora', 'Carla', 'Bert', 'Anna']);
      const groups = screen.getAllByTestId('dispatch-group');
      expect(
        groups.map((g) => {
          const heading = within(g).getByRole('heading');
          return [
            within(heading).getByTestId('group-name').textContent,
            within(heading).getByTestId('vehicle-crew-count').textContent,
          ];
        }),
      ).toEqual([
        ['KDTFA', '1'],
        ['TLFA 4000', '2'],
        ['ohne Fahrzeug', '1'],
      ]);
    });

    it('zeigt in der Überschrift Personen-Icon und Funktionen wie in der Fahrzeugspalte', () => {
      rulesState.rules = {
        stages: [
          { funktion: 'Gruppenkommandant', qualifications: [] },
          { funktion: 'Maschinist', qualifications: [] },
          { funktion: 'Atemschutzträger', qualifications: [] },
        ],
        vehicles: [
          {
            vehicleName: 'TLFA 4000',
            positions: [
              { funktion: 'Gruppenkommandant' },
              { funktion: 'Maschinist' },
              { funktion: 'Atemschutzträger', count: 3 },
            ],
            seats: 7,
          },
        ],
      };
      render(<CrewDispatch />);
      const heading = within(screen.getAllByTestId('dispatch-group')[1]).getByRole('heading');
      const markers = (root: HTMLElement) =>
        [...root.querySelectorAll('[data-present]')].map((m) => [
          m.textContent,
          m.getAttribute('data-present'),
        ]);
      expect(within(heading).getByTestId('PersonIcon')).toBeInTheDocument();
      expect(within(heading).getByTestId('vehicle-seats')).toHaveTextContent('/7');
      expect(markers(heading)).toEqual([
        ['GK', 'true'],
        ['MA', 'false'],
        ['ATS', 'false'],
      ]);
      expect(markers(heading)).toEqual(markers(screen.getByTestId('vehicle-summary-v2')));
    });

    it('zeigt ohne Fahrzeug nur die Zahl, keine offenen Funktionen', () => {
      render(<CrewDispatch />);
      const heading = within(screen.getAllByTestId('dispatch-group')[2]).getByRole('heading');
      expect(within(heading).getByTestId('PersonIcon')).toBeInTheDocument();
      expect(heading.querySelector('[data-present]')).toBeNull();
    });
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

    it('bietet die Qualifikationen der Zusagen samt Anzahl in der Reihenfolge von BlaulichtSMS an', () => {
      render(<CrewDispatch />);
      const bar = screen.getByRole('group', { name: 'Filter' });
      expect(within(bar).getAllByRole('button').map((b) => b.textContent)).toEqual([
        'Alle 3',
        'ATS 1',
        'RLF 2',
      ]);
    });

    it('zählt Kürzel, die nur in der Einsatzkarte gepflegt sind, und zeigt sie an der Person', () => {
      const before = personalState.value;
      personalState.value = {
        persons: [],
        activePersons: [{ id: 'x2', name: 'Carl', zusatzQualifikationen: ['TEC'] }],
      };
      try {
        render(<CrewDispatch />);
        const bar = screen.getByRole('group', { name: 'Filter' });
        expect(within(bar).getByRole('button', { name: 'TEC 1' })).toBeInTheDocument();
        const carlRow = screen.getByText('Carl').closest('.MuiPaper-root') as HTMLElement;
        expect(within(carlRow).getByText('TEC')).toBeInTheDocument();
      } finally {
        personalState.value = before;
      }
    });

    it('zählt auch Personen, die von Hand ergänzt wurden', () => {
      state.crew = [
        ...state.crew,
        {
          ...person('m1', 'Dora'),
          recipientId: 'manual-m1',
          source: 'manual',
          qualifications: [q('q1', 'ATS', 1)],
        },
      ];
      render(<CrewDispatch />);
      const bar = screen.getByRole('group', { name: 'Filter' });
      expect(within(bar).getByRole('button', { name: 'ATS 2' })).toBeInTheDocument();
    });

    it('blendet Personen ohne die Qualifikation ab, ohne sie zu verschieben', () => {
      render(<CrewDispatch />);
      const before = names();
      expect(before).toEqual(['Anna', 'Bert', 'Carl']);
      const bar = screen.getByRole('group', { name: 'Filter' });

      fireEvent.click(within(bar).getByRole('button', { name: 'ATS 1' }));
      expect(card('Bert')).not.toHaveAttribute('data-dimmed');
      expect(card('Anna')).toHaveAttribute('data-dimmed', 'true');
      expect(card('Carl')).toHaveAttribute('data-dimmed', 'true');
      expect(names()).toEqual(before);

      // Mehrere Filter: wer eine davon hat, bleibt hervorgehoben.
      fireEvent.click(within(bar).getByRole('button', { name: 'RLF 2' }));
      expect(card('Anna')).not.toHaveAttribute('data-dimmed');
      expect(card('Carl')).toHaveAttribute('data-dimmed', 'true');

      fireEvent.click(within(bar).getByRole('button', { name: 'Alle 3' }));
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

  it('zeigt nur eigene Fahrzeuge, keine fremden wie Rettung oder Polizei', () => {
    state.vehicles = [
      { id: 'v9', name: 'RTW', type: 'vehicle', fw: 'Rotes Kreuz' },
      { id: 'v8', name: 'Funkstreife', type: 'vehicle', fremd: 'true' },
      { id: 'v2', name: 'TLFA 4000', type: 'vehicle' },
    ] as Fzg[];
    render(<CrewDispatch />);
    const annaRow = screen.getByText('Anna').closest('.MuiPaper-root')!;
    const labels = Array.from(annaRow.querySelectorAll('button')).map(
      (b) => b.textContent,
    );
    expect(labels).toEqual(['TLFA 4000']);
    expect(screen.queryByText('RTW')).not.toBeInTheDocument();
    expect(screen.queryByText('Funkstreife')).not.toBeInTheDocument();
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

  describe('überfülltes Fahrzeug', () => {
    beforeEach(() => {
      rulesState.rules = {
        stages: [],
        vehicles: [{ vehicleName: 'TLFA 4000', positions: [], seats: 1 }],
      };
      state.crew = [person('p1', 'Anna', 'v2'), person('p2', 'Bert', 'v2')];
    });

    it('warnt über der Einteilung, sperrt aber nicht', () => {
      render(<CrewDispatch />);
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Überbelegt, bitte umverteilen: TLFA 4000 (2 Personen bei 1 Platz)',
      );
      // Kein harter Block: Eine dritte Person ließe sich weiter zuteilen.
      const summary = screen.getByTestId('vehicle-summary-v2');
      expect(summary).toHaveAttribute('data-overfilled', 'true');
      expect(within(summary).getByTestId('vehicle-seats')).toHaveTextContent('/1');
    });

    it('markiert das Fahrzeug in der Fahrzeugansicht', () => {
      render(<CrewDispatch />);
      const groups = screen.getAllByTestId('dispatch-group');
      const tlfa = groups.find((g) => g.textContent?.includes('TLFA 4000'))!;
      expect(within(tlfa).getByText('Überbelegt: 2/1')).toBeInTheDocument();
    });

    it('warnt nicht, solange die Sitzplätze reichen', () => {
      state.crew = [person('p1', 'Anna', 'v2'), person('p2', 'Bert')];
      render(<CrewDispatch />);
      expect(screen.queryByText(/Überbelegt/)).not.toBeInTheDocument();
      expect(screen.getByTestId('vehicle-summary-v2')).toHaveAttribute('data-overfilled', 'false');
    });
  });

  it('zeigt den EL statt GK, wenn er laut Regel den GK am Fahrzeug ersetzt', () => {
    rulesState.rules = {
      stages: [
        {
          funktion: 'Einsatzleiter',
          replaces: ['Gruppenkommandant'],
          qualifications: [{ shortForm: 'EL', rank: 1 }],
        },
        { funktion: 'Gruppenkommandant', qualifications: [{ shortForm: 'GK', rank: 1 }] },
      ],
      vehicles: [],
    };
    state.crew = [
      { ...person('p1', 'Anna', 'v1'), funktion: 'Einsatzleiter' },
      { ...person('p2', 'Bert', 'v2'), funktion: 'Einsatzleiter' },
      { ...person('p3', 'Carl', 'v2'), funktion: 'Gruppenkommandant' },
    ];
    state.alarms = [
      { alarmId: 'a1', recipients: [yes('p1', 'Anna'), yes('p2', 'Bert'), yes('p3', 'Carl')] },
    ];
    render(<CrewDispatch />);
    const kdt = screen.getByTestId('vehicle-summary-v1');
    expect(within(kdt).getByText('EL').closest('[data-present]')).toHaveAttribute(
      'data-present',
      'true',
    );
    expect(within(kdt).queryByText('GK')).not.toBeInTheDocument();
    // Sind beide da, stehen beide.
    const tlf = screen.getByTestId('vehicle-summary-v2');
    expect(within(tlf).getByText('GK')).toBeInTheDocument();
    expect(within(tlf).getByText('EL')).toBeInTheDocument();
  });

  it('zeigt einen EL am Fahrzeug ohne Regel zusätzlich, GK bleibt offen', () => {
    state.crew = [{ ...person('p1', 'Anna', 'v1'), funktion: 'Einsatzleiter' }];
    render(<CrewDispatch />);
    const kdt = screen.getByTestId('vehicle-summary-v1');
    expect(within(kdt).getByText('EL').closest('[data-present]')).toHaveAttribute(
      'data-present',
      'true',
    );
    expect(within(kdt).getByText('GK').closest('[data-present]')).toHaveAttribute(
      'data-present',
      'false',
    );
  });

  describe('nur die Funktionen, die das Fahrzeug laut Regel vorsieht', () => {
    beforeEach(() => {
      // TLFA nur mit Maschinist wie SRF und WLF; der EL kommt einmal je
      // Einsatz bevorzugt aufs KDTFA, das sonst keine Position hat.
      rulesState.rules = {
        stages: [
          {
            funktion: 'Einsatzleiter',
            oncePerFirecall: true,
            vehiclePreference: ['KDTFA'],
            replaces: ['Gruppenkommandant'],
            qualifications: [{ shortForm: 'EL', rank: 1 }],
          },
        ],
        vehicles: [
          { vehicleName: 'KDTFA', positions: [], seats: 3 },
          { vehicleName: 'TLFA 4000', positions: [{ funktion: 'Maschinist' }], seats: 3 },
        ],
      };
    });

    const markers = (root: HTMLElement) =>
      [...root.querySelectorAll('[data-present]')].map((m) => m.textContent);

    it('zeigt am Fahrzeug weder GK noch ATS, wenn sie nicht vorgesehen sind', () => {
      render(<CrewDispatch />);
      expect(markers(screen.getByTestId('vehicle-summary-v2'))).toEqual(['MA']);
      expect(markers(screen.getByTestId('vehicle-summary-v1'))).toEqual([]);
    });

    it('zeigt eine nicht vorgesehene Funktion, wenn sie trotzdem besetzt ist', () => {
      state.crew = [{ ...person('p2', 'Bert', 'v2'), funktion: 'Atemschutzträger' }];
      render(<CrewDispatch />);
      expect(markers(screen.getByTestId('vehicle-summary-v2'))).toEqual(['MA', 'ATS']);
    });

    it('bietet an der Person nur die Funktionen des Fahrzeugs an', () => {
      render(<CrewDispatch />);
      const group = screen.getByRole('group', { name: 'Funktion' });
      expect(Array.from(group.querySelectorAll('button')).map((b) => b.textContent)).toEqual([
        'MA',
      ]);
    });

    it('lässt die gewählte Funktion stehen, damit sie sich zurücksetzen lässt', () => {
      state.crew = [{ ...person('p2', 'Bert', 'v2'), funktion: 'Atemschutzträger' }];
      render(<CrewDispatch />);
      const group = screen.getByRole('group', { name: 'Funktion' });
      expect(Array.from(group.querySelectorAll('button')).map((b) => b.textContent)).toEqual([
        'MA',
        'ATS',
      ]);
    });

    it('bietet am Vorzugsfahrzeug die Einmal-Funktion an', () => {
      state.crew = [person('p1', 'Anna', 'v1')];
      state.alarms = [{ alarmId: 'a1', recipients: [yes('p1', 'Anna')] }];
      render(<CrewDispatch />);
      const group = screen.getByRole('group', { name: 'Funktion' });
      expect(Array.from(group.querySelectorAll('button')).map((b) => b.textContent)).toEqual([
        'EL',
      ]);
    });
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
    expect(addFirecallItem.mock.calls[0][0]).not.toHaveProperty('kategorie');
  });

  it('gibt beim Aktivieren die Art aus dem Katalog mit', () => {
    render(<CrewDispatch />);
    fireEvent.click(screen.getByRole('button', { name: 'Mulde' }));
    expect(addFirecallItem).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Mulde', kategorie: 'aufbau' }),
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

  it('nimmt ein Fahrzeug ohne Besatzung ohne Rückfrage heraus', async () => {
    render(<CrewDispatch />);
    const buttons = screen.getAllByRole('button', { name: 'KDTFA' });
    fireEvent.click(buttons[buttons.length - 1]);
    await vi.waitFor(() =>
      expect(updateFirecallItem).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'v1', deleted: true }),
      ),
    );
    expect(screen.queryByRole('button', { name: 'Herausnehmen' })).not.toBeInTheDocument();
    expect(assignVehicle).not.toHaveBeenCalled();
  });

  it('blendet Tablets der Regeln aus, auch ohne geladenen Alarm', () => {
    rulesState.rules = { stages: [], vehicles: [], hiddenRecipients: ['RLFA Tablet'] };
    state.crew = [person('p1', 'Anna'), person('p9', 'RLFA Tablet')];
    state.alarms = undefined as never;
    render(<CrewDispatch />);
    expect(screen.getAllByText('Anna').length).toBeGreaterThan(0);
    expect(screen.queryByText('RLFA Tablet')).not.toBeInTheDocument();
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

  it('lädt die Zusagen je nach Alter des Alarms nach', () => {
    render(<CrewDispatch />);
    expect(alarmsHook).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'fc1' }),
      { refreshMs: expect.any(Function) },
    );
    const { refreshMs } = alarmsHook.mock.calls[0][1] as { refreshMs: (now: number) => number };
    // Der Test-Einsatz hat keine Alarmzeit: ruhiger Takt.
    expect(refreshMs(Date.now())).toBe(30_000);
  });

  it('übernimmt eine neue Zusage in die Besatzung', async () => {
    // The sync runs in a queue, so it starts a moment after the render.
    const settle = () => act(async () => {});
    const { rerender } = render(<CrewDispatch />);
    await settle();
    expect(syncFromAlarms).toHaveBeenCalledTimes(1);
    rerender(<CrewDispatch />);
    await settle();
    expect(syncFromAlarms).toHaveBeenCalledTimes(1);

    state.alarms = [
      {
        alarmId: 'a1',
        recipients: [yes('p1', 'Anna'), yes('p2', 'Bert'), yes('p4', 'Emil')],
      },
    ];
    rerender(<CrewDispatch />);
    await settle();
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

describe('CrewDispatch — Hinweise und Filter', () => {
  const qual = (shortForm: string) => ({
    id: shortForm,
    shortForm,
    name: shortForm,
    order: 1,
    backgroundColor: '#000000',
    color: '#ffffff',
  });

  it('weist ohne aktives Fahrzeug einmal über der Liste darauf hin, nicht je Person', () => {
    state.vehicles = [];
    render(<CrewDispatch />);
    expect(screen.getAllByText('Rechts zuerst ein Fahrzeug aktivieren.')).toHaveLength(1);
  });

  it('löscht nach Rückfrage alle Zuordnungen und bietet Rückgängig an', async () => {
    state.crew = [
      person('p1', 'Anna'),
      { ...person('p2', 'Bert', 'v2'), vehicleName: 'TLFA 4000', funktion: 'Maschinist' },
    ];
    render(<CrewDispatch />);
    fireEvent.click(screen.getByRole('button', { name: 'Alle Zuordnungen löschen' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Eine Person wird von ihrem Fahrzeug genommen');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Löschen' }));
    // Anna war nirgends zugeordnet und bleibt unberührt.
    expect(updateAssignments).toHaveBeenCalledTimes(1);
    expect(updateAssignment).toHaveBeenCalledTimes(1);
    expect(updateAssignment).toHaveBeenCalledWith('p2', {
      vehicleId: null,
      vehicleName: '',
      funktion: 'Feuerwehrmann',
    });
    const [message, , action] = showSnackbar.mock.calls[0] as unknown as [
      string,
      string,
      { onClick: () => void },
    ];
    expect(message).toBe('Eine Zuordnung gelöscht');
    // Noch nicht angekommen: Bert steht noch auf dem TLFA, also nichts zurück.
    updateAssignment.mockClear();
    action.onClick();
    expect(updateAssignment).not.toHaveBeenCalled();
  });

  it('bietet das Löschen ohne Zuordnung nicht an', () => {
    state.crew = [person('p1', 'Anna')];
    render(<CrewDispatch />);
    expect(screen.getByRole('button', { name: 'Alle Zuordnungen löschen' })).toBeDisabled();
  });

  it('nennt bei „Alle“ die Zahl der Zusagen', () => {
    state.crew = [
      { ...person('p1', 'Anna'), qualifications: [qual('ATS')] },
      person('p2', 'Bert', 'v2'),
    ];
    render(<CrewDispatch />);
    const filter = screen.getByRole('group', { name: 'Filter' });
    expect(within(filter).getByRole('button', { name: /Alle/ })).toHaveTextContent('Alle 2');
  });

  it('ergänzt fehlende Kürzel aus dem aktuellen BlaulichtSMS-Stand', () => {
    catalogState.byName = { Anna: [qual('ATS')] };
    render(<CrewDispatch />);
    const filter = screen.getByRole('group', { name: 'Filter' });
    expect(within(filter).getByRole('button', { name: /ATS/ })).toHaveTextContent('ATS 1');
  });
});

describe('CrewDispatch — Vorschlag', () => {
  const rules = {
    stages: [{ funktion: 'Maschinist', qualifications: [{ shortForm: 'TLF', rank: 1 }] }],
    vehicles: [{ vehicleName: 'TLFA 4000', positions: [{ funktion: 'Maschinist' }] }],
  };

  function withQualification(p: CrewAssignment, shortForm: string): CrewAssignment {
    return {
      ...p,
      qualifications: [
        { id: shortForm, shortForm, name: shortForm, order: 1, backgroundColor: '#000000', color: '#ffffff' },
      ],
    };
  }

  it('zeigt den Ablauf der Regeln über den Info-Knopf neben dem Vorschlag', async () => {
    rulesState.rules = rules;
    render(<CrewDispatch />);
    const info = screen.getByRole('button', { name: 'Ablauf des Vorschlags' });
    // Links neben „Vorschlag“ bzw. „Fahrzeuge auffüllen“.
    const propose = screen.getByRole('button', { name: /^(Vorschlag|Fahrzeuge auffüllen)$/ });
    expect(info.compareDocumentPosition(propose) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(info);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Ablauf')).toBeInTheDocument();
    expect(within(dialog).getAllByText('TLF').length).toBeGreaterThan(0);
  });

  it('zeigt ohne Regeln keinen Info-Knopf', () => {
    render(<CrewDispatch />);
    expect(screen.queryByRole('button', { name: 'Ablauf des Vorschlags' })).not.toBeInTheDocument();
  });

  it('mischt bei Gleichstand, statt immer dieselbe Person zu nehmen', () => {
    rulesState.rules = rules;
    state.crew = [
      withQualification(person('p1', 'Anna'), 'TLF'),
      withQualification(person('p2', 'Bert'), 'TLF'),
    ];
    vi.mocked(Math.random).mockReturnValue(0);
    render(<CrewDispatch />);
    fireEvent.click(screen.getByRole('button', { name: 'Vorschlag' }));
    expect(updateAssignment).toHaveBeenCalledWith(
      'p2',
      expect.objectContaining({ funktion: 'Maschinist' }),
    );
    expect(updateAssignment).not.toHaveBeenCalledWith(
      'p1',
      expect.objectContaining({ funktion: 'Maschinist' }),
    );
  });

  it('schreibt den ganzen Vorschlag in einem Batch', () => {
    rulesState.rules = rules;
    state.crew = [
      withQualification(person('p1', 'Anna'), 'TLF'),
      withQualification(person('p2', 'Bert'), 'TLF'),
    ];
    render(<CrewDispatch />);
    fireEvent.click(screen.getByRole('button', { name: 'Vorschlag' }));
    expect(updateAssignments).toHaveBeenCalledTimes(1);
    const [changes] = updateAssignments.mock.calls[0] as unknown as [{ id: string }[]];
    expect(changes.length).toBe(updateAssignment.mock.calls.length);
    expect(changes.length).toBeGreaterThan(0);
  });

  it('ist ohne Einteilungsregeln deaktiviert', () => {
    render(<CrewDispatch />);
    expect(screen.getByRole('button', { name: 'Vorschlag' })).toBeDisabled();
  });

  it('teilt nach den Regeln ein und bietet Rückgängig an', () => {
    rulesState.rules = rules;
    state.crew = [withQualification(person('p1', 'Anna'), 'TLF'), person('p2', 'Bert', 'v2')];
    render(<CrewDispatch />);
    fireEvent.click(screen.getByRole('button', { name: 'Vorschlag' }));
    expect(updateAssignment).toHaveBeenCalledWith('p1', {
      vehicleId: 'v2',
      vehicleName: 'TLFA 4000',
      funktion: 'Maschinist',
    });
    const [message, severity, action] = showSnackbar.mock.calls[0] as unknown as [
      string,
      string,
      { label: string; onClick: () => void },
    ];
    expect(message).toBe('Vorschlag: 1 Funktion besetzt, 0 offen');
    expect(severity).toBe('success');
    expect(action.label).toBe('Rückgängig');
  });

  it('stellt mit Rückgängig den vorigen Stand her, nicht aber von Hand Geändertes', () => {
    rulesState.rules = rules;
    state.crew = [withQualification(person('p1', 'Anna'), 'TLF'), person('p2', 'Bert', 'v2')];
    const { rerender } = render(<CrewDispatch />);
    fireEvent.click(screen.getByRole('button', { name: 'Vorschlag' }));
    const undo = (showSnackbar.mock.calls[0] as unknown as [string, string, { onClick: () => void }])[2];

    // Der Vorschlag ist angekommen: Anna steht als MA auf dem TLFA.
    state.crew = [
      { ...withQualification(person('p1', 'Anna', 'v2'), 'TLF'), vehicleName: 'TLFA 4000', funktion: 'Maschinist' },
      person('p2', 'Bert', 'v2'),
    ];
    rerender(<CrewDispatch />);
    updateAssignment.mockClear();
    undo.onClick();
    expect(updateAssignment).toHaveBeenCalledWith('p1', {
      vehicleId: null,
      vehicleName: '',
      funktion: 'Feuerwehrmann',
    });

    // Inzwischen von Hand umgesetzt: bleibt.
    state.crew = [
      { ...withQualification(person('p1', 'Anna', 'v1'), 'TLF'), vehicleName: 'KDTFA', funktion: 'Maschinist' },
      person('p2', 'Bert', 'v2'),
    ];
    rerender(<CrewDispatch />);
    updateAssignment.mockClear();
    undo.onClick();
    expect(updateAssignment).not.toHaveBeenCalled();
  });

  describe('Ausrückeordnung', () => {
    const dispatchRules = {
      ...rules,
      vehicles: [
        { vehicleName: 'TLFA 4000', positions: [{ funktion: 'Maschinist' }] },
        { vehicleName: 'RLFA 3000/100', positions: [{ funktion: 'Maschinist' }] },
      ],
      dispatchOrders: [
        { id: 'std', name: 'Standard', levels: [], vehicles: ['TLFA 4000'] },
        { id: 'b3', name: 'Brand groß', levels: ['B3'], vehicles: ['RLFA 3000/100', 'TLFA 4000'] },
        {
          id: 'ueb',
          name: 'Überörtlich',
          levels: [],
          ueberoertlich: true,
          vehicles: ['KDTFA', 'TLFA 4000'],
        },
      ],
    };

    function alarmWith(text: string, coordinates?: { lat: number; lon: number }) {
      state.alarms = [
        {
          alarmId: 'a1',
          alarmText: text,
          ...(coordinates ? { geolocation: { coordinates } } : {}),
          recipients: [yes('p1', 'Anna'), yes('p2', 'Bert')],
        } as (typeof state.alarms & object)[number],
      ];
    }

    it('wählt die Regel nach Alarmstufe und aktiviert ihre Fahrzeuge', () => {
      rulesState.rules = dispatchRules;
      alarmWith('Neusiedl am See/Sirene/B3/Gebäudebrand/Neusiedl am See/Hauptplatz/1');
      render(<CrewDispatch />);
      expect(screen.getByRole('combobox', { name: 'Ausrückeordnung' })).toHaveTextContent(
        'Brand groß',
      );
      expect(screen.getByText('Alarmstufe B3')).toBeInTheDocument();
      expect(screen.getByRole('switch', { name: 'überörtlich' })).not.toBeChecked();
      fireEvent.click(
        screen.getByRole('button', { name: 'Fahrzeuge laut Ausrückeordnung zuweisen' }),
      );
      expect(addFirecallItem).toHaveBeenCalledTimes(1);
      expect(addFirecallItem).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'RLFA 3000/100', type: 'vehicle' }),
      );
    });

    it('nimmt bei einer BMA ohne Ortsnamen die Koordinaten des Alarms', () => {
      rulesState.rules = dispatchRules;
      state.alarms = [
        {
          alarmId: 'a1',
          alarmText: 'Neusiedl am See/SA1/BMA/Hotel Beispiel/Seestraße/40',
          geolocation: { coordinates: { lat: 47.9455, lon: 16.8425 } },
          recipients: [yes('p1', 'Anna'), yes('p2', 'Bert')],
        } as (typeof state.alarms & object)[number],
      ];
      render(<CrewDispatch />);
      expect(screen.getByRole('switch', { name: 'überörtlich' })).not.toBeChecked();
      expect(screen.getByText('laut Umkreis um das Feuerwehrhaus')).toBeInTheDocument();
      expect(screen.getByRole('combobox', { name: 'Ausrückeordnung' })).toHaveTextContent(
        'Standard',
      );
    });

    it('zeigt die Fahrzeuge in der Reihenfolge der Ausrückeordnung', () => {
      rulesState.rules = dispatchRules;
      alarmWith('Neusiedl am See/Sirene/B3/Gebäudebrand/Neusiedl am See/Hauptplatz/1');
      render(<CrewDispatch />);
      const column = screen.getByRole('heading', { name: 'Fahrzeuge' }).parentElement!;
      const names = Array.from(column.querySelectorAll('button[aria-label]')).map((b) =>
        b.getAttribute('aria-label'),
      );
      // Erst die der Regel, wie dort gereiht, dann der Rest wie im Katalog.
      expect(names).toEqual(['RLFA 3000/100', 'TLFA 4000', 'KDTFA', 'Mulde']);
    });

    it('erkennt überörtlich an den Koordinaten und lässt es umschalten', () => {
      rulesState.rules = dispatchRules;
      // Rund 5 km vom Feuerwehrhaus, ohne den eigenen Ort im Text.
      alarmWith('Neusiedl am See/Sirene/B2/Brand/Nachbarort/Neustift/1', { lat: 47.915, lon: 16.89 });
      render(<CrewDispatch />);
      const combobox = screen.getByRole('combobox', { name: 'Ausrückeordnung' });
      expect(combobox).toHaveTextContent('Überörtlich');
      fireEvent.click(screen.getByRole('switch', { name: 'überörtlich' }));
      expect(combobox).toHaveTextContent('Standard');
      expect(screen.getByText('von Hand')).toBeInTheDocument();
    });

    describe('Fahrzeuge laut Ausrückeordnung', () => {
      const b3 = 'Neusiedl am See/Sirene/B3/Gebäudebrand/Neusiedl am See/Hauptplatz/1';

      it('aktiviert beim Öffnen keine Fahrzeuge von selbst', () => {
        rulesState.rules = dispatchRules;
        state.synced = true;
        state.vehicles = [];
        state.crew = [withQualification(person('p1', 'Anna'), 'TLF')];
        alarmWith(b3);
        render(<CrewDispatch />);
        expect(addFirecallItem).not.toHaveBeenCalled();
        expect(updateAssignment).not.toHaveBeenCalled();
      });

      it('zeigt den Knopf über den Fahrzeugen und aktiviert die fehlenden', () => {
        rulesState.rules = dispatchRules;
        state.vehicles = [];
        alarmWith(b3);
        render(<CrewDispatch />);
        const column = screen.getByRole('heading', { name: 'Fahrzeuge' }).parentElement!;
        const button = screen.getByRole('button', {
          name: 'Fahrzeuge laut Ausrückeordnung zuweisen',
        });
        expect(column).toContainElement(button);
        fireEvent.click(button);
        expect(addFirecallItem.mock.calls.map(([item]) => (item as Fzg).name)).toEqual([
          'RLFA 3000/100',
          'TLFA 4000',
        ]);
        expect(updateAssignment).not.toHaveBeenCalled();
      });

      it('blendet den Knopf aus, wenn alle Fahrzeuge der Regel aktiv sind', () => {
        rulesState.rules = dispatchRules;
        state.vehicles = [
          { id: 'v3', name: 'RLFA 3000/100', type: 'vehicle' },
          { id: 'v2', name: 'TLFA 4000', type: 'vehicle' },
        ] as Fzg[];
        alarmWith(b3);
        render(<CrewDispatch />);
        expect(
          screen.queryByRole('button', { name: 'Fahrzeuge laut Ausrückeordnung zuweisen' }),
        ).not.toBeInTheDocument();
      });

      it('rückt mit „Vorschlag“ erst aus, wenn kein Fahrzeug aktiv ist', () => {
        rulesState.rules = dispatchRules;
        state.vehicles = [];
        state.crew = [withQualification(person('p1', 'Anna'), 'TLF')];
        alarmWith(b3);
        const { rerender } = render(<CrewDispatch />);
        expect(addFirecallItem).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Vorschlag' }));
        // One person is not enough for the TLFA as well.
        expect(addFirecallItem.mock.calls.map(([item]) => (item as Fzg).name)).toEqual([
          'RLFA 3000/100',
        ]);
        expect(screen.getByText('Nicht besetzt: TLFA 4000: 1 Person fehlt')).toBeInTheDocument();
        expect(showSnackbar).toHaveBeenCalledWith(
          'Ausrückeordnung „Brand groß“: 1 Fahrzeug aktiviert',
          'info',
        );
        expect(updateAssignment).not.toHaveBeenCalled();

        // Das Fahrzeug ist angekommen: Anna kommt als MA aufs RLFA.
        state.vehicles = [{ id: 'v3', name: 'RLFA 3000/100', type: 'vehicle' }] as Fzg[];
        rerender(<CrewDispatch />);
        expect(updateAssignment).toHaveBeenCalledWith('p1', {
          vehicleId: 'v3',
          vehicleName: 'RLFA 3000/100',
          funktion: 'Maschinist',
        });
        expect(addFirecallItem).toHaveBeenCalledTimes(1);
      });

      it('aktiviert mit dem nächsten Druck ein weiteres Fahrzeug, sobald genug zugesagt haben', () => {
        rulesState.rules = dispatchRules;
        state.vehicles = [{ id: 'v3', name: 'RLFA 3000/100', type: 'vehicle' }] as Fzg[];
        state.crew = [
          {
            ...withQualification(person('p1', 'Anna', 'v3'), 'TLF'),
            vehicleName: 'RLFA 3000/100',
            funktion: 'Maschinist',
          },
          withQualification(person('p2', 'Bert'), 'TLF'),
        ];
        alarmWith(b3);
        render(<CrewDispatch />);
        expect(screen.queryByText(/^Nicht besetzt/)).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Vorschlag' }));
        expect(addFirecallItem.mock.calls.map(([item]) => (item as Fzg).name)).toEqual([
          'TLFA 4000',
        ]);
      });

      it('schlägt nach dem Ausrücken nichts von selbst vor, wenn niemand zugesagt hat', () => {
        rulesState.rules = dispatchRules;
        state.vehicles = [];
        state.crew = [];
        alarmWith(b3);
        state.alarms![0].recipients = [];
        const { rerender } = render(<CrewDispatch />);
        fireEvent.click(screen.getByRole('button', { name: 'Vorschlag' }));
        state.vehicles = [
          { id: 'v3', name: 'RLFA 3000/100', type: 'vehicle' },
          { id: 'v2', name: 'TLFA 4000', type: 'vehicle' },
        ] as Fzg[];
        rerender(<CrewDispatch />);
        // Spätere Zusagen teilt erst der nächste Druck ein.
        state.crew = [withQualification(person('p1', 'Anna'), 'TLF')];
        alarmWith(b3);
        rerender(<CrewDispatch />);
        expect(updateAssignment).not.toHaveBeenCalled();
      });

      it('zeigt den Knopf ohne Schreibrecht nicht', () => {
        writeAccess.mockReturnValue(false);
        rulesState.rules = dispatchRules;
        state.vehicles = [];
        alarmWith(b3);
        render(<CrewDispatch />);
        expect(
          screen.queryByRole('button', { name: 'Fahrzeuge laut Ausrückeordnung zuweisen' }),
        ).not.toBeInTheDocument();
        expect(addFirecallItem).not.toHaveBeenCalled();
      });
    });

    it('besetzt nach der Reihenfolge der gewählten Regel', () => {
      rulesState.rules = dispatchRules;
      state.vehicles = [
        { id: 'v2', name: 'TLFA 4000', type: 'vehicle' },
        { id: 'v3', name: 'RLFA 3000/100', type: 'vehicle' },
      ] as Fzg[];
      state.crew = [withQualification(person('p1', 'Anna'), 'TLF')];
      alarmWith('Neusiedl am See/Sirene/B3/Gebäudebrand/Neusiedl am See/Hauptplatz/1');
      render(<CrewDispatch />);
      fireEvent.click(screen.getByRole('button', { name: 'Vorschlag' }));
      expect(updateAssignment).toHaveBeenCalledWith('p1', {
        vehicleId: 'v3',
        vehicleName: 'RLFA 3000/100',
        funktion: 'Maschinist',
      });
    });
  });

  it('meldet offene Positionen', () => {
    rulesState.rules = rules;
    render(<CrewDispatch />);
    // Für den MA hat niemand TLF: Der Knopf füllt gleich die Sitzplätze.
    fireEvent.click(screen.getByRole('button', { name: 'Fahrzeuge auffüllen' }));
    expect(screen.getByText('Offen: MA TLFA 4000')).toBeInTheDocument();
  });

  it('heißt „Fahrzeuge auffüllen“, sobald die Funktionen besetzt sind', () => {
    rulesState.rules = rules;
    state.crew = [withQualification(person('p1', 'Anna'), 'TLF'), person('p2', 'Bert', 'v2')];
    const { rerender } = render(<CrewDispatch />);
    expect(screen.getByRole('button', { name: 'Vorschlag' })).toBeInTheDocument();

    // Der erste Vorschlag ist angekommen: Anna fährt MA auf dem TLFA.
    state.crew = [
      { ...withQualification(person('p1', 'Anna', 'v2'), 'TLF'), vehicleName: 'TLFA 4000', funktion: 'Maschinist' },
      person('p2', 'Bert', 'v2'),
    ];
    rerender(<CrewDispatch />);
    expect(screen.getByRole('button', { name: 'Fahrzeuge auffüllen' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Vorschlag' })).not.toBeInTheDocument();
  });

  it('heißt ohne aktives Fahrzeug „Vorschlag“, weil er erst ausrückt', () => {
    rulesState.rules = rules;
    state.vehicles = [];
    render(<CrewDispatch />);
    expect(screen.getByRole('button', { name: 'Vorschlag' })).toBeInTheDocument();
  });

  it('shows message and arrival time of a person', () => {
    state.crew = [
      {
        ...person('p1', 'Anna'),
        participationMessage: 'Test Nachricht',
        estimatedArrival: '2026-12-18T14:47:14.101Z',
      },
      person('p2', 'Bert'),
    ];
    render(<CrewDispatch />);
    expect(screen.getByText('Test Nachricht')).toBeInTheDocument();
    expect(screen.getByText('an ~15:47')).toBeInTheDocument();
    expect(screen.getAllByTestId('crew-message')).toHaveLength(1);
  });
});
