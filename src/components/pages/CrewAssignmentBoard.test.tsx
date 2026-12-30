// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { renderWithIntl as render } from '../../test-utils/intlRender';
import { CrewAssignment, Fzg } from '../firebase/firestore';
import { BlaulichtSmsAlarm } from '../../app/blaulicht-sms/actions';

const {
  mockSyncFromAlarms,
  mockAddManualPerson,
  mockAddPersonFromRecipient,
  mockAssignVehicle,
  mockUpdateFunktion,
  mockRemoveAssignment,
  mockUseMediaQuery,
  mockAddFirecallItem,
  mockUpdateFirecallItem,
  mockWriteAccess,
} = vi.hoisted(() => ({
  mockSyncFromAlarms: vi.fn(),
  mockAddManualPerson: vi.fn(),
  mockAddPersonFromRecipient: vi.fn(),
  mockAssignVehicle: vi.fn(),
  mockUpdateFunktion: vi.fn(),
  mockRemoveAssignment: vi.fn(),
  mockUseMediaQuery: vi.fn(() => false),
  mockAddFirecallItem: vi.fn(),
  mockUpdateFirecallItem: vi.fn(),
  mockWriteAccess: vi.fn(() => true),
}));

const mockAssignments: CrewAssignment[] = [
  {
    id: 'a1',
    recipientId: 'r1',
    name: 'Max Mustermann',
    vehicleId: null,
    vehicleName: '',
    funktion: 'Feuerwehrmann',
    source: 'alarm',
  },
  {
    id: 'a2',
    recipientId: 'r2',
    name: 'Anna Beispiel',
    vehicleId: 'v1',
    vehicleName: 'KDTFA',
    funktion: 'Maschinist',
    source: 'alarm',
  },
  {
    id: 'a3',
    recipientId: 'r3',
    name: 'Fritz Nein',
    vehicleId: null,
    vehicleName: '',
    funktion: 'Feuerwehrmann',
    source: 'manual',
  },
  // Legacy manual entry created before the `source` field existed.
  {
    id: 'a4',
    recipientId: 'manual-1699000000000',
    name: 'Legacy Walkin',
    vehicleId: null,
    vehicleName: '',
    funktion: 'Feuerwehrmann',
  },
];

const mockVehicles: Fzg[] = [
  { id: 'v1', name: 'KDTFA', type: 'vehicle' },
  { id: 'v2', name: 'TLFA 4000', type: 'vehicle' },
] as Fzg[];

vi.mock('@dnd-kit/core', () => ({
  DndContext: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="dnd-context">{children}</div>
  ),
  DragOverlay: () => null,
  useDraggable: () => ({
    attributes: {},
    listeners: {},
    setNodeRef: vi.fn(),
    transform: null,
    isDragging: false,
  }),
  useDroppable: () => ({
    isOver: false,
    setNodeRef: vi.fn(),
  }),
  useSensor: vi.fn((_sensor: unknown, _options?: unknown) => ({})),
  useSensors: vi.fn((..._sensors: unknown[]) => []),
  MouseSensor: vi.fn(),
  TouchSensor: vi.fn(),
}));

const fahrtenbuchPersons = vi.hoisted(() => ({
  activePersons: [] as { id: string; name: string }[],
}));

vi.mock('../../hooks/useFahrtenbuchPersons', () => ({
  default: () => ({
    persons: fahrtenbuchPersons.activePersons,
    activePersons: fahrtenbuchPersons.activePersons,
  }),
}));

vi.mock('../../hooks/useCrewAssignments', () => ({
  default: () => ({
    crewAssignments: mockAssignments,
    syncFromAlarms: mockSyncFromAlarms,
    addManualPerson: mockAddManualPerson,
    addPersonFromRecipient: mockAddPersonFromRecipient,
    assignVehicle: mockAssignVehicle,
    updateFunktion: mockUpdateFunktion,
    removeAssignment: mockRemoveAssignment,
  }),
}));

vi.mock('../../hooks/useVehicles', () => ({
  default: () => ({
    vehicles: mockVehicles,
    tacticalUnits: [],
    rohre: [],
    otherItems: [],
    displayItems: [],
    firecallItems: [],
  }),
}));

// Die Chip-Leiste und `handleAddVehicle` beziehen die Fahrzeugliste hierüber;
// der echte Hook öffnet ein Firestore-Abo und zöge Firebase in den Test.
vi.mock('../../hooks/useKostenersatzVehicles', () => ({
  useKostenersatzVehicles: () => ({
    vehicles: [
      { id: 'kdtfa', name: 'KDTFA', rateId: '2.01', sortOrder: 1 },
      { id: 'tlfa-4000', name: 'TLFA 4000', rateId: '2.05', sortOrder: 3 },
      { id: 'mehrzweckboot', name: 'Mehrzweckboot', rateId: '8.01', sortOrder: 17 },
    ],
    vehiclesById: new Map(),
    loading: false,
    error: null,
    isUsingDefaults: false,
  }),
}));

// Der Board-Code fragt das Schreibrecht ab; der echte Hook zieht die
// Firebase-Login-Kette (und damit server-only Module) in den Test.
vi.mock('../../hooks/useFirecallWriteAccess', () => ({
  default: mockWriteAccess,
}));

vi.mock('../../hooks/useFirecallItemAdd', () => ({
  default: () => mockAddFirecallItem,
}));

vi.mock('../../hooks/useFirecallItemUpdate', () => ({
  default: () => mockUpdateFirecallItem,
}));

vi.mock('../../hooks/useFirecall', () => ({
  useFirecall: () => ({ lat: 47.8, lng: 16.8 }),
  useFirecallId: () => 'test-firecall-id',
}));

vi.mock('@mui/material/useMediaQuery', () => ({
  default: mockUseMediaQuery,
}));

vi.mock('@mui/material', async () => {
  const actual =
    await vi.importActual<typeof import('@mui/material')>('@mui/material');
  return {
    ...actual,
    useMediaQuery: mockUseMediaQuery,
  };
});

import CrewAssignmentBoard from './CrewAssignmentBoard';

const mockAlarm: BlaulichtSmsAlarm = {
  productType: 'blaulichtsms',
  customerId: 'c1',
  customerName: 'FF Test',
  alarmId: 'alarm1',
  scenarioId: null,
  indexNumber: 1,
  alarmGroups: [],
  alarmDate: '2024-01-15T12:00:00Z',
  endDate: '',
  authorName: 'Test Author',
  alarmText: 'Brandalarm',
  audioUrl: null,
  needsAcknowledgement: true,
  usersAlertedCount: 10,
  geolocation: {
    coordinates: { lat: 47.8, lon: 16.8 },
    positionSetByAuthor: false,
    radius: null,
    distance: null,
    duration: null,
    address: null,
  },
  coordinates: null,
  recipients: [
    {
      id: 'r1',
      name: 'Max Mustermann',
      participation: 'yes',
      msisdn: '',
      comment: '',
      participationMessage: null,
      functions: [],
    },
    {
      id: 'r2',
      name: 'Anna Beispiel',
      participation: 'yes',
      msisdn: '',
      comment: '',
      participationMessage: null,
      functions: [],
    },
    {
      id: 'r3',
      name: 'Fritz Nein',
      participation: 'no',
      msisdn: '',
      comment: '',
      participationMessage: null,
      functions: [],
    },
    {
      id: 'r4',
      name: 'Nina Ausstehend',
      participation: 'pending',
      msisdn: '',
      comment: '',
      participationMessage: null,
      functions: [],
    },
  ],
};

describe('CrewAssignmentBoard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseMediaQuery.mockReturnValue(false);
    mockWriteAccess.mockReturnValue(true);
    fahrtenbuchPersons.activePersons = [];
  });

  it('renders Besatzung heading', () => {
    render(<CrewAssignmentBoard alarms={[mockAlarm]} />);
    expect(screen.getByText('Besatzung')).toBeInTheDocument();
  });

  it('verlinkt die Einteilung mit großen Schaltflächen für das Tablet', () => {
    render(<CrewAssignmentBoard alarms={[mockAlarm]} />);
    expect(screen.getByRole('link', { name: /Einteilung/ })).toHaveAttribute(
      'href',
      '/einsatz/test-firecall-id/einteilung',
    );
  });

  it('calls syncFromAlarms on mount with the alarm list', async () => {
    render(<CrewAssignmentBoard alarms={[mockAlarm]} />);
    await waitFor(() =>
      expect(mockSyncFromAlarms).toHaveBeenCalledWith([mockAlarm], undefined),
    );
  });

  it('renders confirmed person names in table', () => {
    render(<CrewAssignmentBoard alarms={[mockAlarm]} />);
    expect(screen.getByText('Max Mustermann')).toBeInTheDocument();
    expect(screen.getByText('Anna Beispiel')).toBeInTheDocument();
  });

  it('keeps a manually added declined person visible', () => {
    render(<CrewAssignmentBoard alarms={[mockAlarm]} />);
    expect(screen.getByText('Fritz Nein')).toBeInTheDocument();
  });

  it('keeps a legacy manual entry (no source) visible with an alarm loaded', () => {
    render(<CrewAssignmentBoard alarms={[mockAlarm]} />);
    expect(screen.getByText('Legacy Walkin')).toBeInTheDocument();
  });

  it('hides an alarm-source person who is no longer confirmed', () => {
    const withdrawn: BlaulichtSmsAlarm = {
      ...mockAlarm,
      recipients: mockAlarm.recipients.map((r) =>
        r.id === 'r2' ? { ...r, participation: 'no' as const } : r,
      ),
    };
    render(<CrewAssignmentBoard alarms={[withdrawn]} />);
    expect(screen.queryByText('Anna Beispiel')).not.toBeInTheDocument();
    expect(screen.getByText('Max Mustermann')).toBeInTheDocument();
    expect(screen.getByText('Fritz Nein')).toBeInTheDocument();
  });

  it('renders Kanban columns on desktop with vehicle names', () => {
    mockUseMediaQuery.mockReturnValue(false);
    render(<CrewAssignmentBoard alarms={[mockAlarm]} />);
    expect(screen.getByText('Verfügbar')).toBeInTheDocument();
    expect(screen.getAllByText('KDTFA').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('TLFA 4000').length).toBeGreaterThanOrEqual(1);
  });

  it('renders table with headers on mobile', () => {
    mockUseMediaQuery.mockReturnValue(true);
    render(<CrewAssignmentBoard alarms={[mockAlarm]} />);
    expect(screen.getByText('Name')).toBeInTheDocument();
    expect(screen.getByText('Funktion')).toBeInTheDocument();
    expect(screen.getByText('Fahrzeug')).toBeInTheDocument();
  });

  it('offers non-yes, not-yet-added recipients as autocomplete options', async () => {
    const userEvent = (await import('@testing-library/user-event')).default;
    const user = userEvent.setup();
    render(<CrewAssignmentBoard alarms={[mockAlarm]} />);
    const input = screen.getByLabelText('Weitere Person hinzufügen');
    await user.click(input);
    // Nina (r4, pending) is non-yes and not already in the crew list → an option,
    // rendered with its status label. Fritz (r3) is already added → NOT an option.
    expect(screen.getByText(/Nina Ausstehend \(ausstehend\)/)).toBeInTheDocument();
    // yes-recipients and already-added recipients are NOT offered as options
    // (Max/Anna confirmed; Fritz already in the crew list). They appear at most
    // as crew rows, never as a status-labelled option.
    expect(screen.queryByText(/Max Mustermann \(/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Fritz Nein \(/)).not.toBeInTheDocument();
  });

  describe('adding a person', () => {
    const typePersonName = async (text: string) => {
      const userEvent = (await import('@testing-library/user-event')).default;
      const user = userEvent.setup();
      const input = screen.getByLabelText('Weitere Person hinzufügen');
      await user.click(input);
      await user.type(input, text);
      return user;
    };

    // Ohne expliziten Hint leitet Chromium die Tastaturaktion selbst ab, findet
    // ein nachfolgendes fokussierbares Element und wählt IME_ACTION_NEXT. Die
    // Aktion behandelt der Browser intern — Fokus weiter, kein
    // Tastenereignis —, der Enter-Handler liefe also nie (#712).
    it('declares an explicit enter key hint so Android sends Enter instead of advancing focus', () => {
      render(<CrewAssignmentBoard alarms={[mockAlarm]} />);
      expect(screen.getByLabelText('Weitere Person hinzufügen')).toHaveAttribute(
        'enterkeyhint',
        'done',
      );
    });

    it('assigns a typed name that matches an offered recipient to that recipient', async () => {
      render(<CrewAssignmentBoard alarms={[mockAlarm]} />);
      const user = await typePersonName('Nina Ausstehend');
      await user.keyboard('{Enter}');
      expect(mockAddPersonFromRecipient).toHaveBeenCalledWith({
        id: 'r4',
        name: 'Nina Ausstehend',
        participation: 'pending',
      });
      expect(mockAddManualPerson).not.toHaveBeenCalled();
    });

    it('adds an unknown name as a manual entry', async () => {
      render(<CrewAssignmentBoard alarms={[mockAlarm]} />);
      const user = await typePersonName('Hans Vorbeigekommen');
      await user.keyboard('{Enter}');
      expect(mockAddManualPerson).toHaveBeenCalledWith('Hans Vorbeigekommen');
      expect(mockAddPersonFromRecipient).not.toHaveBeenCalled();
    });

    // Der halb getippte Name darf nicht zusätzlich als manuelle Person landen.
    it('adds only the recipient when an option is picked with the keyboard', async () => {
      render(<CrewAssignmentBoard alarms={[mockAlarm]} />);
      const user = await typePersonName('Nina');
      await user.keyboard('{ArrowDown}{Enter}');
      expect(mockAddPersonFromRecipient).toHaveBeenCalledWith({
        id: 'r4',
        name: 'Nina Ausstehend',
        participation: 'pending',
      });
      expect(mockAddManualPerson).not.toHaveBeenCalled();
    });
  });

  it('bietet auch die Personen des Fahrtenbuchs zur Auswahl', async () => {
    // Damit die Auswahl auch bei einem Einsatz ohne Alarm Namen anbietet — und
    // für jemanden, der gar kein BlaulichtSMS hat.
    fahrtenbuchPersons.activePersons = [{ id: 'p9', name: 'Eva Neu' }];
    const userEvent = (await import('@testing-library/user-event')).default;
    const user = userEvent.setup();
    render(<CrewAssignmentBoard alarms={[mockAlarm]} />);

    await user.click(screen.getByLabelText('Weitere Person hinzufügen'));
    await user.click(await screen.findByText(/Eva Neu \(Personenliste\)/));

    // Ohne Empfänger-ID entsteht der Eintrag wie eine Eingabe von Hand, aber
    // mit der gepflegten Schreibweise.
    expect(mockAddManualPerson).toHaveBeenCalledWith('Eva Neu');
    expect(mockAddPersonFromRecipient).not.toHaveBeenCalled();
  });

  it('bietet eine Person nicht doppelt an, nur weil der Name gedreht ist', async () => {
    // „Mustermann Max" aus BlaulichtSMS und „Max Mustermann" aus der
    // Personenliste sind ein Mensch — und Max steht schon in der Besatzung.
    fahrtenbuchPersons.activePersons = [
      { id: 'p1', name: 'Mustermann Max' },
      { id: 'p2', name: 'Nina Ausstehend' },
    ];
    const userEvent = (await import('@testing-library/user-event')).default;
    const user = userEvent.setup();
    render(<CrewAssignmentBoard alarms={[mockAlarm]} />);

    await user.click(screen.getByLabelText('Weitere Person hinzufügen'));

    expect(
      screen.queryByText(/Mustermann Max \(Personenliste\)/),
    ).not.toBeInTheDocument();
    // Nina ist schon als Alarm-Empfänger dabei; der Empfänger hat Vorrang,
    // über ihn ist die Person eindeutig identifiziert.
    expect(
      screen.queryByText(/Nina Ausstehend \(Personenliste\)/),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(/Nina Ausstehend \(ausstehend\)/),
    ).toBeInTheDocument();
  });

  it('zeigt die Besatzung in der Schreibweise der Personenliste', () => {
    // Aus BlaulichtSMS kommt „Nachname Vorname"; gezeigt wird die gepflegte
    // Schreibweise, damit dieselbe Person nicht in zwei Varianten auftaucht.
    // Der Eintrag heißt „Max Mustermann", die Personenliste führt ihn gedreht —
    // maßgeblich ist die Liste, egal in welcher Richtung.
    fahrtenbuchPersons.activePersons = [{ id: 'p1', name: 'Mustermann Max' }];
    render(<CrewAssignmentBoard alarms={[mockAlarm]} />);

    expect(screen.getAllByText('Mustermann Max').length).toBeGreaterThanOrEqual(
      1,
    );
    expect(screen.queryByText('Max Mustermann')).not.toBeInTheDocument();
  });

  it('lässt einen Namen ohne Treffer unverändert', () => {
    // Geraten wird nicht — Vor- und Nachname aus einer beliebigen Zeichenkette
    // zu erkennen geht nicht verlässlich.
    fahrtenbuchPersons.activePersons = [{ id: 'p9', name: 'Eva Neu' }];
    render(<CrewAssignmentBoard alarms={[mockAlarm]} />);
    expect(screen.getAllByText('Max Mustermann').length).toBeGreaterThanOrEqual(
      1,
    );
  });

  describe('mehrere Alarme (#835)', () => {
    // BlaulichtSMS vergibt die Empfänger-ID je Alarm: Dieselbe Person kommt im
    // zweiten Alarm mit einer anderen ID.
    const recipient = (
      id: string,
      name: string,
      participation: 'yes' | 'no' | 'pending',
    ) => ({
      ...mockAlarm.recipients[0],
      id,
      name,
      participation,
    });
    const withdrawnFirst: BlaulichtSmsAlarm = {
      ...mockAlarm,
      recipients: mockAlarm.recipients.map((r) =>
        r.id === 'r2' ? { ...r, participation: 'no' as const } : r,
      ),
    };
    const secondAlarm: BlaulichtSmsAlarm = {
      ...mockAlarm,
      alarmId: 'alarm2',
      recipients: [
        recipient('r1-b', 'Max Mustermann', 'yes'),
        recipient('r2-b', 'Anna Beispiel', 'yes'),
        recipient('r4-b', 'Nina Ausstehend', 'yes'),
      ],
    };
    const originalLength = mockAssignments.length;

    afterEach(() => {
      mockAssignments.splice(originalLength);
    });

    it('zeigt einen Eintrag, dessen Person nur im anderen Alarm zugesagt hat', () => {
      render(<CrewAssignmentBoard alarms={[withdrawnFirst, secondAlarm]} />);
      expect(screen.getByText('Anna Beispiel')).toBeInTheDocument();
    });

    it('zeigt eine Person mit zwei Einträgen nur einmal', () => {
      mockAssignments.push({
        id: 'a5',
        recipientId: 'r1-b',
        name: 'Max Mustermann',
        vehicleId: 'v2',
        vehicleName: 'TLFA 4000',
        funktion: 'Maschinist',
        source: 'alarm',
      });
      render(<CrewAssignmentBoard alarms={[mockAlarm, secondAlarm]} />);
      expect(screen.getAllByText('Max Mustermann')).toHaveLength(1);
    });

    it('bietet niemanden an, der in einem anderen Alarm zugesagt hat', async () => {
      const userEvent = (await import('@testing-library/user-event')).default;
      const user = userEvent.setup();
      render(<CrewAssignmentBoard alarms={[mockAlarm, secondAlarm]} />);
      await user.click(screen.getByLabelText('Weitere Person hinzufügen'));
      expect(
        screen.queryByText(/Nina Ausstehend \(/),
      ).not.toBeInTheDocument();
    });
  });

  describe('Aufbauten und Anhänger', () => {
    beforeEach(() => {
      mockVehicles.push({
        id: 'v3',
        name: 'WLA Bergung',
        type: 'vehicle',
      } as Fzg);
    });

    afterEach(() => {
      mockVehicles.pop();
    });

    it('bekommt auf dem Desktop keine eigene Spalte', () => {
      // Eine Spalte, in der nie jemand stehen kann, verdrängt auf dem Desktop
      // die besetzbaren Fahrzeuge aus dem Bild (#801).
      render(<CrewAssignmentBoard />);
      // „TLFA 4000" steht auch auf einem Chip der Schnellauswahl, die Spalte
      // ist der zweite Treffer.
      expect(screen.getAllByText('TLFA 4000').length).toBeGreaterThan(1);
      expect(screen.queryByText('WLA Bergung')).not.toBeInTheDocument();
    });

    it('bekommt auch mobil keinen eigenen Abschnitt', () => {
      mockUseMediaQuery.mockReturnValue(true);
      render(<CrewAssignmentBoard />);
      expect(screen.queryByText(/WLA Bergung/)).not.toBeInTheDocument();
    });

    it('bleibt sichtbar, solange noch Personen zugeordnet sind', () => {
      // Zuordnungen aus der Zeit vor #795 dürfen nicht unsichtbar werden —
      // sonst hängen sie am Aufbau fest und niemand kann sie auflösen.
      mockAssignments.push({
        id: 'a5',
        recipientId: 'r5',
        name: 'Alt Zuordnung',
        vehicleId: 'v3',
        vehicleName: 'WLA Bergung',
        funktion: 'Feuerwehrmann',
        source: 'manual',
      });
      try {
        render(<CrewAssignmentBoard />);
        expect(screen.getByText('WLA Bergung')).toBeInTheDocument();
        expect(screen.getByText('Alt Zuordnung')).toBeInTheDocument();
        expect(screen.getByText('Keine Personenzuordnung')).toBeInTheDocument();
      } finally {
        mockAssignments.pop();
      }
    });

    it('bietet den Aufbau in keinem Auswahlfeld an', async () => {
      // Das Fahrzeug-Auswahlfeld steht in der Tabelle; auf dem Desktop tragen
      // die Karten nur die Funktion.
      mockUseMediaQuery.mockReturnValue(true);
      render(<CrewAssignmentBoard />);
      // Reihenfolge der Auswahlfelder: erst die Personensuche, dann je Zeile
      // Funktion und Fahrzeug.
      fireEvent.mouseDown(screen.getAllByRole('combobox')[2]);
      expect(
        await screen.findByRole('option', { name: 'TLFA 4000' }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole('option', { name: 'WLA Bergung' }),
      ).not.toBeInTheDocument();
    });
  });

  describe('Fahrzeuge fremder Feuerwehren', () => {
    const foreign: Fzg[] = [
      { id: 'w1', name: 'TLFA Weiden', fw: 'Weiden am See', type: 'vehicle' },
      { id: 'w2', name: 'KLF Weiden', fw: 'FF Weiden am See', type: 'vehicle' },
      { id: 'j1', name: 'TLF Jois', fw: 'Jois', type: 'vehicle' },
      { id: 'r1', name: 'RTW', fremd: 'true', type: 'vehicle' },
      // Weder Feuerwehr noch vorgefertigtes Fahrzeug: fremd.
      { id: 'p1', name: 'Polizei', type: 'vehicle' },
    ] as Fzg[];

    beforeEach(() => {
      // Fremde vor die eigenen gemischt: Die Reihenfolge aus Firestore darf
      // nicht durchschlagen.
      mockVehicles.unshift(...foreign);
    });

    afterEach(() => {
      mockVehicles.splice(0, foreign.length);
    });

    it('zeigt je fremder Feuerwehr einen zugeklappten Abschnitt nach den eigenen', () => {
      render(<CrewAssignmentBoard />);
      const headers = screen.getAllByTestId('crew-fw-group');
      expect(headers.map((h) => h.textContent)).toEqual([
        expect.stringContaining('Jois'),
        expect.stringContaining('Weiden am See'),
        expect.stringContaining('Ohne Feuerwehr'),
      ]);
      // Zugeklappt: Die Fahrzeuge der fremden Wehren stehen nicht im Board.
      expect(screen.queryByText('TLFA Weiden')).not.toBeInTheDocument();
      expect(screen.queryByText('RTW')).not.toBeInTheDocument();
      // Die eigenen Spalten stehen davor.
      const kdtfa = screen.getAllByText('KDTFA').at(-1)!;
      expect(
        kdtfa.compareDocumentPosition(headers[0]) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it('fasst Schreibvarianten derselben Feuerwehr zusammen', () => {
      render(<CrewAssignmentBoard />);
      const weiden = screen
        .getAllByTestId('crew-fw-group')
        .filter((h) => h.textContent?.includes('Weiden'));
      expect(weiden).toHaveLength(1);
      expect(weiden[0]).toHaveTextContent(/2 Fahrzeuge/);
    });

    it('klappt einen Abschnitt auf Klick auf', async () => {
      const userEvent = (await import('@testing-library/user-event')).default;
      const user = userEvent.setup();
      render(<CrewAssignmentBoard />);
      await user.click(screen.getByRole('button', { name: /Weiden am See/ }));
      expect(await screen.findByText('TLFA Weiden')).toBeInTheDocument();
      expect(screen.getByText('KLF Weiden')).toBeInTheDocument();
      expect(screen.queryByText('TLF Jois')).not.toBeInTheDocument();
    });

    it('zeigt einen Abschnitt mit zugeordneten Personen aufgeklappt', () => {
      mockAssignments.push({
        id: 'a6',
        recipientId: 'r6',
        name: 'Gast Helfer',
        vehicleId: 'j1',
        vehicleName: 'TLF Jois',
        funktion: 'Feuerwehrmann',
        source: 'manual',
      });
      try {
        render(<CrewAssignmentBoard />);
        expect(screen.getByText('TLF Jois')).toBeInTheDocument();
        expect(screen.getByText('Gast Helfer')).toBeInTheDocument();
        expect(screen.queryByText('TLFA Weiden')).not.toBeInTheDocument();
      } finally {
        mockAssignments.pop();
      }
    });

    it('klappt die Abschnitte auch mobil zu', async () => {
      mockUseMediaQuery.mockReturnValue(true);
      const userEvent = (await import('@testing-library/user-event')).default;
      const user = userEvent.setup();
      render(<CrewAssignmentBoard />);
      expect(screen.getAllByTestId('crew-fw-group')).toHaveLength(3);
      expect(screen.queryByText(/TLFA Weiden/)).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: /Weiden am See/ }));
      expect(screen.getByText(/TLFA Weiden/)).toBeInTheDocument();
    });

    it('bietet im Auswahlfeld zuerst die eigenen, dann die fremden nach Feuerwehr an', async () => {
      mockUseMediaQuery.mockReturnValue(true);
      render(<CrewAssignmentBoard />);
      fireEvent.mouseDown(screen.getAllByRole('combobox')[2]);
      const listbox = await screen.findByRole('listbox');
      const entries = Array.from(listbox.children).map((el) =>
        el.textContent?.trim(),
      );
      expect(entries).toEqual([
        '—',
        'Neusiedl am See',
        'KDTFA',
        'TLFA 4000',
        'Jois',
        'TLF Jois',
        'Weiden am See',
        'TLFA Weiden',
        'KLF Weiden',
        'Ohne Feuerwehr',
        'RTW',
        'Polizei',
      ]);
    });
  });

  it('zeigt ohne fremde Fahrzeuge keine Feuerwehr-Überschriften', async () => {
    mockUseMediaQuery.mockReturnValue(true);
    render(<CrewAssignmentBoard />);
    expect(screen.queryAllByTestId('crew-fw-group')).toHaveLength(0);
    fireEvent.mouseDown(screen.getAllByRole('combobox')[2]);
    const listbox = await screen.findByRole('listbox');
    expect(
      Array.from(listbox.children).map((el) => el.textContent?.trim()),
    ).toEqual(['—', 'KDTFA', 'TLFA 4000']);
  });

  describe('removing a vehicle', () => {
    const removeVehicle = async (name: string) => {
      const userEvent = (await import('@testing-library/user-event')).default;
      const user = userEvent.setup();
      await user.click(
        screen.getAllByLabelText(`${name} aus dem Einsatz entfernen`)[0],
      );
      return user;
    };

    it('asks for confirmation instead of removing right away', async () => {
      render(<CrewAssignmentBoard alarms={[mockAlarm]} />);
      await removeVehicle('TLFA 4000');
      expect(screen.getByText('TLFA 4000 entfernen')).toBeInTheDocument();
      expect(mockUpdateFirecallItem).not.toHaveBeenCalled();
    });

    it('soft-deletes the vehicle after confirmation', async () => {
      render(<CrewAssignmentBoard alarms={[mockAlarm]} />);
      const user = await removeVehicle('TLFA 4000');
      await user.click(screen.getByRole('button', { name: 'ja' }));
      expect(mockUpdateFirecallItem).toHaveBeenCalledWith({
        ...mockVehicles[1],
        deleted: true,
      });
    });

    it('keeps the vehicle when the confirmation is declined', async () => {
      render(<CrewAssignmentBoard alarms={[mockAlarm]} />);
      const user = await removeVehicle('TLFA 4000');
      await user.click(screen.getByRole('button', { name: 'nein' }));
      expect(mockUpdateFirecallItem).not.toHaveBeenCalled();
      expect(mockAssignVehicle).not.toHaveBeenCalled();
    });

    it('moves the crew of the removed vehicle back to unassigned', async () => {
      render(<CrewAssignmentBoard alarms={[mockAlarm]} />);
      const user = await removeVehicle('KDTFA');
      // Anna Beispiel (a2) sits in KDTFA and must not be deleted with it.
      expect(
        screen.getByText(/Die zugeordnete Person wird/),
      ).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'ja' }));
      expect(mockAssignVehicle).toHaveBeenCalledWith('a2', null, '');
      expect(mockRemoveAssignment).not.toHaveBeenCalled();
      expect(mockUpdateFirecallItem).toHaveBeenCalledWith({
        ...mockVehicles[0],
        deleted: true,
      });
    });

    it('removes a vehicle from the quick-add chips as well', async () => {
      render(<CrewAssignmentBoard alarms={[mockAlarm]} />);
      const userEvent = (await import('@testing-library/user-event')).default;
      const user = userEvent.setup();
      // Column header and quick-add chip both offer removal.
      const buttons = screen.getAllByLabelText(
        'TLFA 4000 aus dem Einsatz entfernen',
      );
      expect(buttons.length).toBe(2);
      await user.click(buttons[buttons.length - 1]);
      await user.click(screen.getByRole('button', { name: 'ja' }));
      expect(mockUpdateFirecallItem).toHaveBeenCalledWith({
        ...mockVehicles[1],
        deleted: true,
      });
    });

    it('offers removal on mobile too', async () => {
      mockUseMediaQuery.mockReturnValue(true);
      render(<CrewAssignmentBoard alarms={[mockAlarm]} />);
      const user = await removeVehicle('TLFA 4000');
      await user.click(screen.getByRole('button', { name: 'ja' }));
      expect(mockUpdateFirecallItem).toHaveBeenCalledWith({
        ...mockVehicles[1],
        deleted: true,
      });
    });

    it('offers no removal without write access', () => {
      mockWriteAccess.mockReturnValue(false);
      render(<CrewAssignmentBoard alarms={[mockAlarm]} />);
      expect(
        screen.queryAllByLabelText('KDTFA aus dem Einsatz entfernen'),
      ).toHaveLength(0);
    });
  });
});
