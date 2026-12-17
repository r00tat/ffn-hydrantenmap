// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Geraet, GeraetBestand, GeraetEinsatz } from '../../common/geraet';
import { renderWithIntl as render } from '../../test-utils/intlRender';

const state = vi.hoisted(() => ({
  groups: ['ffnd'] as string[],
  entries: [] as GeraetEinsatz[],
  geraeteGroupId: vi.fn(),
  alarm: null as unknown,
  fuellungen: [] as unknown[],
  fuellungenArgs: vi.fn(),
}));

vi.mock('../../hooks/useFirecall', () => ({
  default: () => ({ id: 'fc1', name: 'Ölspur', group: 'ffnd', blaulichtSmsAlarmId: 'a1' }),
  FirecallContext: { Provider: () => null },
}));
vi.mock('../../hooks/useFirebaseLogin', () => ({
  default: () => ({ email: 'erika.musterfrau@example.com', groups: state.groups }),
}));
vi.mock('../../hooks/useFahrtenbuchEntries', () => ({ default: () => [] }));
vi.mock('../../app/blaulicht-sms/actions', () => ({ getBlaulichtSmsAlarmById: async () => state.alarm }));
vi.mock('../firebase/firebase', () => ({ default: {}, firestore: {}, auth: {} }));
vi.mock('../../hooks/useAtemschutzEinsatzdaten', () => ({ default: () => ({}) }));
vi.mock('../../hooks/useAtemschutzGeraete', () => ({
  default: () => ({ geraete: [{ id: 'g1', inventarNr: 'INV-0815' }] }),
}));
vi.mock('../../hooks/useAtemschutzFuellungen', () => ({
  default: (groupId?: string, options?: unknown) => {
    state.fuellungenArgs(groupId, options);
    return { fuellungen: groupId ? state.fuellungen : [], flaschenGesamt: 0 };
  },
}));

const vlies: Geraet = {
  id: 'vlies',
  bezeichnung: 'Bindevlies Economy',
  inventarNr: 'BV-1',
  verbrauchsmaterial: true,
  einheit: 'Sack',
  bestandGesamt: 10,
  active: true,
  createdAt: '',
  createdBy: '',
  updatedAt: '',
  updatedBy: '',
};
const srf: GeraetBestand = {
  id: 'srf',
  geraetId: 'vlies',
  lagerortKey: 'fahrzeug|srf|gr 2',
  lagerort: { art: 'fahrzeug', fahrzeug: 'SRF', laderaum: 'GR 2' },
  anzahl: 3,
};
vi.mock('../../hooks/useGeraete', () => ({
  default: (groupId?: string) => {
    state.geraeteGroupId(groupId);
    return {
      geraete: groupId ? [vlies] : [],
      bestaende: [],
      bestaendeByGeraet: new Map(),
      bestandById: new Map(groupId ? [['srf', srf]] : []),
      loading: false,
      fromCache: false,
    };
  },
}));
vi.mock('../Geraete/einsatz/useGeraetEinsatz', () => ({
  default: () => ({ entries: state.entries, loading: false, fromCache: false }),
}));

import { PrintEinsatzablauf, PrintFuellprotokoll, PrintGeraete } from './PrintEinsatzExtras';

const verbrauch: GeraetEinsatz = {
  id: 'e1',
  groupId: 'ffnd',
  geraetId: 'vlies',
  geraetName: 'Bindevlies (Kopie)',
  art: 'verbraucht',
  bestandId: 'srf',
  menge: 2,
  zeitpunkt: '2026-10-04T10:00:00.000Z',
  createdAt: '2026-10-04T10:00:00.000Z',
  createdBy: 'erika.musterfrau@example.com',
};

describe('PrintGeraete', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.groups = ['ffnd'];
    state.entries = [];
  });

  it('druckt Geräte und Verbrauchsmaterial des Einsatzes wie die Sybos-Seite', () => {
    state.entries = [verbrauch, { ...verbrauch, id: 'e2', menge: 1 }];
    render(<PrintGeraete />);
    expect(screen.getByRole('heading', { name: 'Geräte & Material' })).toBeInTheDocument();
    expect(screen.getByText('Bindevlies Economy')).toBeInTheDocument();
    expect(screen.getByText('BV-1')).toBeInTheDocument();
    expect(screen.getByText('3 Sack')).toBeInTheDocument();
    expect(screen.getByText('SRF · GR 2')).toBeInTheDocument();
  });

  it('passt auf die Seite: ohne Sybos-ID, Stunden in der Mengen-Spalte', () => {
    state.entries = [
      verbrauch,
      {
        ...verbrauch,
        id: 'e3',
        geraetId: 'aggregat',
        geraetName: 'Stromaggregat',
        art: 'zugeordnet',
        bestandId: undefined,
        menge: undefined,
        stunden: 1.5,
      },
    ];
    render(<PrintGeraete />);
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers).toEqual(['Bezeichnung', 'Inventar-Nr.', 'Art', 'Menge', 'Lagerort', 'Bemerkung']);
    expect(screen.getByText('1,5 h')).toBeInTheDocument();
    expect(screen.getByText('2 Sack')).toBeInTheDocument();
  });

  it('ohne Einträge kein Abschnitt', () => {
    const { container } = render(<PrintGeraete />);
    expect(container).toBeEmptyDOMElement();
  });

  it('ein Einsatz-Gast liest keine Stammdaten und druckt den kopierten Namen', () => {
    state.groups = ['allUsers'];
    state.entries = [verbrauch];
    render(<PrintGeraete />);
    expect(state.geraeteGroupId).not.toHaveBeenCalledWith('ffnd');
    expect(screen.getByText('Bindevlies (Kopie)')).toBeInTheDocument();
  });
});

describe('PrintEinsatzablauf', () => {
  it('druckt zur Alarmierung Zeit, Auslöser, Gruppen und Zusagen', async () => {
    state.alarm = {
      alarmId: 'a1',
      alarmText: 'B2 Zimmerbrand Musterstraße 1',
      alarmDate: '2026-09-02T10:00:00',
      authorName: 'LSZ',
      alarmGroups: [{ groupId: 'g', groupName: 'Gesamtalarm' }],
      recipients: [
        {
          id: '1',
          name: 'Max Mustermann',
          participation: 'yes',
          functions: [{ shortForm: 'GK', order: 1 }],
        },
        { id: '2', name: 'Erika Musterfrau', participation: 'no', functions: [] },
      ],
    };
    render(<PrintEinsatzablauf />);
    expect(await screen.findByText('B2 Zimmerbrand Musterstraße 1')).toBeInTheDocument();
    expect(screen.getByText('02.09.2026 10:00')).toBeInTheDocument();
    expect(screen.getByText('LSZ')).toBeInTheDocument();
    expect(screen.getByText('Gesamtalarm')).toBeInTheDocument();
    expect(screen.getByText('1 (GK 1)')).toBeInTheDocument();
    expect(screen.queryByText(/Mustermann|Musterfrau/)).not.toBeInTheDocument();
  });
});

describe('PrintFuellprotokoll', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.groups = ['ffnd'];
    state.fuellungen = [
      {
        id: 'f1',
        geraetId: 'g1',
        flaschenNummer: 'F-12',
        feuerwehr: 'FF Musterdorf',
        anzahl: 2,
        startdruck: 50,
        enddruck: 300,
        gefuelltVon: 'Max Mustermann',
        zeitpunkt: '2026-09-02T11:00:00.000Z',
        firecallId: 'fc1',
        firecallName: 'Ölspur',
      },
    ];
  });

  it('druckt die Füllungen des Einsatzes ohne die Spalte Anlass', () => {
    render(<PrintFuellprotokoll />);
    expect(state.fuellungenArgs).toHaveBeenCalledWith('ffnd', { firecallId: 'fc1' });
    expect(screen.getByRole('heading', { name: 'Füllprotokoll' })).toBeInTheDocument();
    // Die Kennung aus den Stammdaten gewinnt über die eingetippte Nummer.
    expect(screen.getByText('INV-0815')).toBeInTheDocument();
    expect(screen.getByText('FF Musterdorf')).toBeInTheDocument();
    expect(screen.getByText('2 Flaschen gefüllt')).toBeInTheDocument();
    expect(screen.queryByText('Ölspur')).not.toBeInTheDocument();
  });

  it('fragt für einen Einsatz-Gast nicht ab und druckt keinen Abschnitt', () => {
    state.groups = ['allUsers'];
    const { container } = render(<PrintFuellprotokoll />);
    expect(state.fuellungenArgs).not.toHaveBeenCalledWith('ffnd', expect.anything());
    expect(container).toBeEmptyDOMElement();
  });
});
