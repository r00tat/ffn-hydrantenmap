// @vitest-environment jsdom
import { act, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getWidgetRegistration, updateZusagenWidget, collections, state } = vi.hoisted(() => ({
  getWidgetRegistration: vi.fn(),
  updateZusagenWidget: vi.fn(),
  collections: {} as Record<string, unknown[]>,
  state: {
    firecall: {} as Record<string, unknown>,
    login: {} as Record<string, unknown>,
    changed: undefined as (() => void) | undefined,
  },
}));

vi.mock('../../lib/nativeHomeScreen', () => ({
  getWidgetRegistration: () => getWidgetRegistration(),
  updateZusagenWidget: (s: unknown) => updateZusagenWidget(s),
  onWidgetRegistrationChanged: (listener: () => void) => {
    state.changed = listener;
    return () => {
      state.changed = undefined;
    };
  },
}));
vi.mock('../../hooks/useFirecall', () => ({ useLastFirecall: () => state.firecall }));
vi.mock('../../hooks/useFirebaseLogin', () => ({ default: () => state.login }));
const EMPTY: unknown[] = [];
let loading = false;
let rulesLoaded = true;
vi.mock('../../hooks/useFirebaseCollection', () => ({
  useFirebaseCollectionState: ({
    collectionName,
    pathSegments,
  }: {
    collectionName: string;
    pathSegments: string[];
  }) => ({
    records: collectionName ? (collections[[collectionName, ...pathSegments].join('/')] ?? EMPTY) : EMPTY,
    loading: !!collectionName && loading,
    fromCache: false,
  }),
}));
vi.mock('../../hooks/useEinteilungRules', () => ({
  default: () => ({ rules: undefined, loaded: rulesLoaded }),
}));
vi.mock('../../hooks/useGroupCrewFunktionen', async () => {
  const { BUILTIN_CREW_FUNKTIONEN } = await import('../../common/crewFunktionen');
  return { default: () => BUILTIN_CREW_FUNKTIONEN };
});
const NO_PERSONS = { activePersons: [] };
vi.mock('../../hooks/useFahrtenbuchPersons', () => ({ default: () => NO_PERSONS }));

import ZusagenWidgetSync from './ZusagenWidgetSync';

async function flush() {
  await act(async () => {
    await Promise.resolve();
  });
}

const recent = () => new Date(Date.now() - 5 * 60_000).toISOString();

beforeEach(() => {
  vi.clearAllMocks();
  loading = false;
  rulesLoaded = true;
  state.changed = undefined;
  for (const key of Object.keys(collections)) delete collections[key];
  state.firecall = { id: 'call1', name: 'Brand Musterstraße', group: 'ffnd', date: recent() };
  state.login = { groups: ['ffnd'], isAuthorized: true };
  collections['call/call1/crew'] = [
    { id: 'p1', recipientId: 'r1', name: 'Max Muster', vehicleId: 'v1', vehicleName: 'RLF', funktion: 'Maschinist' },
    { id: 'p2', recipientId: 'r2', name: 'Anna Beispiel', vehicleId: null, vehicleName: '', funktion: 'Feuerwehrmann' },
  ];
  collections['call/call1/item'] = [{ id: 'v1', name: 'RLF', type: 'vehicle' }];
  getWidgetRegistration.mockResolvedValue({ installationId: 'i1', token: 't', widgets: ['zusagen'] });
  updateZusagenWidget.mockResolvedValue(undefined);
});

describe('ZusagenWidgetSync', () => {
  it('übergibt den Stand des jüngsten Einsatzes ans Widget', async () => {
    render(<ZusagenWidgetSync />);
    await flush();
    expect(updateZusagenWidget).toHaveBeenCalledTimes(1);
    expect(updateZusagenWidget.mock.calls[0][0]).toMatchObject({
      firecallId: 'call1',
      firecallName: 'Brand Musterstraße',
      canWrite: true,
      vehicles: [{ id: 'v1', name: 'RLF' }],
      persons: [
        { id: 'p1', name: 'Max Muster', v: 0, f: 'MA' },
        { id: 'p2', name: 'Anna Beispiel' },
      ],
    });
  });

  it('abonniert ohne Zusagen-Widget nichts und sendet nichts', async () => {
    getWidgetRegistration.mockResolvedValue({ installationId: 'i1', token: 't', widgets: ['atemschutz'] });
    render(<ZusagenWidgetSync />);
    await flush();
    expect(updateZusagenWidget).not.toHaveBeenCalled();
  });

  it('sendet nichts, solange der jüngste Einsatz noch lädt', async () => {
    state.firecall = { id: 'unknown' };
    render(<ZusagenWidgetSync />);
    await flush();
    expect(updateZusagenWidget).not.toHaveBeenCalled();
  });

  it('sendet nichts, solange Besatzung, Fahrzeuge oder Regeln laden', async () => {
    loading = true;
    const { unmount } = render(<ZusagenWidgetSync />);
    await flush();
    expect(updateZusagenWidget).not.toHaveBeenCalled();
    unmount();
    loading = false;
    rulesLoaded = false;
    render(<ZusagenWidgetSync />);
    await flush();
    expect(updateZusagenWidget).not.toHaveBeenCalled();
  });

  it('zeigt den jüngsten Einsatz auch nach mehr als 24 Stunden', async () => {
    state.firecall = { ...state.firecall, date: new Date(Date.now() - 72 * 3600_000).toISOString() };
    render(<ZusagenWidgetSync />);
    await flush();
    expect(updateZusagenWidget.mock.calls[0][0]).toMatchObject({ firecallId: state.firecall.id });
  });

  it('sendet für einen Einsatz außerhalb der eigenen Gruppen (Gast) den leeren Stand', async () => {
    state.login = { groups: [], isAuthorized: true };
    render(<ZusagenWidgetSync />);
    await flush();
    expect(updateZusagenWidget.mock.calls[0][0]).toMatchObject({ firecallId: '' });
  });

  it('sendet bei gleichem Inhalt nicht erneut', async () => {
    const { rerender } = render(<ZusagenWidgetSync />);
    await flush();
    rerender(<ZusagenWidgetSync />);
    await flush();
    expect(updateZusagenWidget).toHaveBeenCalledTimes(1);
  });
});
