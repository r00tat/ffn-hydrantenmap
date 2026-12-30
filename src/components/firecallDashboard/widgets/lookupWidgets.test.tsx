// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Firecall } from '../../firebase/firestore';
import { renderWithIntl } from '../../../test-utils/intlRender';
import { DashboardProvider } from '../dashboardContext';

const mocks = vi.hoisted(() => {
  const roadEvents = vi.fn();
  return {
    source: { roadEvents },
    roadEvents,
    waterLevels: {} as object,
    queryClusters: vi.fn(),
    online: true,
    hazmat: [[], 'idle'] as unknown[],
    openEricards: vi.fn(),
    locations: [] as unknown[],
    live: { isSharing: false, isPending: false },
    toggle: vi.fn(),
    can: true,
    canWrite: true,
    routes: ['/kennzeichen', '/rettungskarten'],
  };
});
vi.mock('../../Map/layers/LayerDataSource', () => ({ useLayerDataSource: () => mocks.source }));
vi.mock('../../../hooks/useWaterLevels', () => ({
  default: () => mocks.waterLevels,
  waterLevelDetailUrl: () => 'https://example.test',
}));
vi.mock('../../firebase/clusterQuery', () => ({ queryClusters: mocks.queryClusters }));
vi.mock('../../../hooks/useOnline', () => ({ default: () => mocks.online }));
vi.mock('../../../hooks/useHazmatDb', () => ({ default: () => mocks.hazmat }));
vi.mock('../../../common/ericards', () => ({ openEricards: mocks.openEricards }));
vi.mock('../../../hooks/useLiveLocations', () => ({ useLiveLocations: () => mocks.locations }));
vi.mock('../../LiveLocation/useLiveLocationControl', () => ({
  default: () => ({ ...mocks.live, toggle: mocks.toggle, dialogs: null }),
}));
vi.mock('../../../hooks/useFeature', () => ({
  useRouteEnabled: () => (path: string) => mocks.routes.includes(path),
  useFirecallFeature: () => true,
}));
vi.mock('../../../hooks/useFirecallWriteAccess', () => ({ default: () => mocks.canWrite }));
vi.mock('../../../hooks/usePermissions', () => ({ useCanAny: () => mocks.can }));
vi.mock('../../Kennzeichen/LicensePlateQuery', () => ({ default: () => <p>plate query</p> }));
vi.mock('../../Rettungskarten/RescueSheetSearch', () => ({ default: () => <p>sheet search</p> }));
vi.mock('../../site/FirecallLink', () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

import HazmatSearchWidget, { parseHazmatTerm } from './HazmatSearchWidget';
import LiveLocationsWidget from './LiveLocationsWidget';
import ReportWidget from './ReportWidget';
import TrafficWidget from './TrafficWidget';
import VehicleLookupWidget from './VehicleLookupWidget';
import WaterLevelsWidget from './WaterLevelsWidget';
import WaterSupplyWidget from './WaterSupplyWidget';

const show = (widget: React.ReactElement, firecall: Partial<Firecall> = {}) =>
  renderWithIntl(
    <DashboardProvider
      value={{
        firecall: { id: 'fc1', name: 'Übung', lat: 47.95, lng: 16.84, ...firecall },
        alarms: undefined,
        canWrite: true,
        patchFirecall: vi.fn(),
      }}
    >
      {widget}
    </DashboardProvider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  mocks.waterLevels = { stations: [], status: 'ready' };
  mocks.online = true;
  mocks.hazmat = [[], 'idle'];
  mocks.locations = [];
  mocks.live = { isSharing: false, isPending: false };
  mocks.can = true;
  mocks.canWrite = true;
  mocks.routes = ['/kennzeichen', '/rettungskarten'];
});

describe('WaterLevelsWidget', () => {
  const gauge = (name: string, lat: number, more: object = {}) => ({
    slug: name,
    name,
    lat,
    lng: 16.84,
    waterLevelUnit: 'cm',
    timestamp: '30.12.2026 10:00',
    ...more,
  });

  it('shows the nearest gauge that measures the level, with its time', () => {
    mocks.waterLevels = {
      stations: [
        gauge('Fluss B', 48.1, { waterLevel: '90' }),
        gauge('Regenmesser', 47.951),
        gauge('See A', 47.96, { waterLevel: '11545' }),
      ],
      status: 'ready',
    };
    show(<WaterLevelsWidget size="S" />);
    expect(screen.getByText('11545 cm')).toBeInTheDocument();
    expect(screen.getByText(/See A · 1,1 km/)).toHaveTextContent('Stand 30.12.2026 10:00');
  });

  it('tells a failure from no gauge nearby', () => {
    const { unmount } = show(<WaterLevelsWidget size="M" />);
    expect(screen.getByText('Kein Pegel im Umkreis von 50 km')).toBeInTheDocument();
    unmount();
    mocks.waterLevels = { stations: [], status: 'failed' };
    show(<WaterLevelsWidget size="M" />);
    expect(screen.getByText('Pegelstände konnten nicht geladen werden.')).toBeInTheDocument();
  });
});

describe('WaterSupplyWidget', () => {
  it('lists the sources by distance with direction and navigation', async () => {
    mocks.queryClusters.mockResolvedValue([
      {
        hydranten: [
          { name: 'H2', lat: 47.955, lng: 16.84 },
          { name: 'H1', typ: 'Überflurhydrant', dimension: '100', lat: 47.951, lng: 16.84 },
        ],
      },
    ]);
    show(<WaterSupplyWidget size="M" />);
    expect(await screen.findByText('Überflurhydrant H1')).toBeInTheDocument();
    expect(screen.getByText('111 m N')).toBeInTheDocument();
    expect(screen.getByText('DN 100')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')[1]).toHaveTextContent('Hydrant H2');
    expect(screen.getAllByRole('button', { name: 'Navigation starten' })).toHaveLength(2);
  });

  it('does not claim that there is none after an error', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.queryClusters.mockRejectedValue(new Error('offline'));
    show(<WaterSupplyWidget size="S" />);
    expect(await screen.findByText('Entnahmestellen konnten nicht geladen werden.')).toBeInTheDocument();
  });
});

describe('TrafficWidget', () => {
  const report = (id: string, kind: string) => ({
    key: id,
    id,
    kind,
    source: 'evis',
    road: id,
    description: `Meldung ${id}`,
    path: [[47.96, 16.84]],
  });
  const load = (events: object[], more: object = {}) =>
    mocks.roadEvents.mockResolvedValue({ configured: true, events, failedFeeds: [], ...more });

  it('counts the reports and closures', async () => {
    load([report('B50', 'restriction'), report('B51', 'closure')]);
    show(<TrafficWidget size="S" />);
    expect(await screen.findByText('1 Sperre')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
  });

  it('shows the full text with its source, closures first', async () => {
    load([report('B50', 'restriction'), report('B51', 'closure')]);
    show(<TrafficWidget size="M" />);
    await screen.findByText('Meldung B50');
    const items = screen.getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Meldung B51');
    expect(items[0]).toHaveTextContent(/EVIS\.AT.*1,1 km vom Einsatzort/);
  });

  it('gives no all-clear when reports are missing', async () => {
    load([], { failedFeeds: ['x'] });
    const { unmount } = show(<TrafficWidget size="S" />);
    expect(await screen.findByText(/Ein Teil der Verkehrsmeldungen/)).toBeInTheDocument();
    unmount();
    mocks.online = false;
    show(<TrafficWidget size="S" />);
    expect(screen.getByText('Verkehrsmeldungen sind offline nicht verfügbar.')).toBeInTheDocument();
    expect(screen.queryByText(/Keine Meldungen/)).toBeNull();
  });
});

describe('HazmatSearchWidget', () => {
  it('takes a number with or without UN, everything else as a name', () => {
    expect(parseHazmatTerm(' UN 1203')).toEqual({ unNumber: '1203', name: '' });
    expect(parseHazmatTerm('1203')).toEqual({ unNumber: '1203', name: '' });
    expect(parseHazmatTerm('Benzin')).toEqual({ unNumber: '', name: 'Benzin' });
  });

  it('shows the matches and opens the ERICards', () => {
    mocks.hazmat = [[{ unNumber: '1203', name: 'Benzin' }], 'done'];
    show(<HazmatSearchWidget size="S" />);
    fireEvent.click(screen.getByRole('button', { name: 'Benzin in den Ericards öffnen' }));
    expect(mocks.openEricards).toHaveBeenCalledWith('1203', '');
  });

  it('never shows a substance of an earlier input', () => {
    mocks.hazmat = [[{ unNumber: '1203', name: 'Benzin' }], 'searching'];
    show(<HazmatSearchWidget size="M" />);
    expect(screen.queryByText('Benzin')).toBeNull();
    expect(screen.queryByText('Kein Stoff gefunden')).toBeNull();
  });
});

describe('VehicleLookupWidget', () => {
  it('switches between license plate and rescue sheet', () => {
    show(<VehicleLookupWidget size="M" />);
    expect(screen.getByText('plate query')).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href', '/kennzeichen');
    fireEvent.click(screen.getByRole('button', { name: 'Rettungskarte' }));
    expect(screen.getByText('sheet search')).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href', '/rettungskarten');
  });

  it.each([
    ['permission', () => (mocks.can = false)],
    ['write access', () => (mocks.canWrite = false)],
    ['the module', () => (mocks.routes = ['/rettungskarten'])],
  ])('offers no license plate query without %s', (_, remove) => {
    remove();
    show(<VehicleLookupWidget size="M" />);
    expect(screen.queryByText('plate query')).toBeNull();
    expect(screen.getByText('sheet search')).toBeInTheDocument();
  });
});

describe('LiveLocationsWidget', () => {
  const location = (name: string, ageMs: number) => ({
    id: name,
    name,
    lat: 47.95,
    lng: 16.84,
    updatedAtMs: Date.now() - ageMs,
  });

  it('lists who shares the location and leaves out expired ones', () => {
    mocks.locations = [location('Person B', 60_000), location('Person A', 6 * 60_000)];
    show(<LiveLocationsWidget size="M" />);
    expect(screen.getByText('Person B')).toBeInTheDocument();
    expect(screen.getByText('vor 1 Minute')).toBeInTheDocument();
    expect(screen.queryByText('Person A')).toBeNull();
  });

  it('starts and stops the own location', () => {
    const { unmount } = show(<LiveLocationsWidget size="S" />);
    fireEvent.click(screen.getByRole('button', { name: 'Standort teilen' }));
    expect(mocks.toggle).toHaveBeenCalled();
    unmount();
    mocks.live = { isSharing: true, isPending: false };
    show(<LiveLocationsWidget size="S" />);
    expect(screen.getByRole('button', { name: 'Teilen beenden' })).toBeEnabled();
  });

  it('cannot be started on a read-only firecall', () => {
    show(<LiveLocationsWidget size="S" />, { readOnly: true });
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('ReportWidget', () => {
  it('links to Sybos and reports a failed download', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 500 });
    vi.stubGlobal('fetch', fetchMock);
    show(<ReportWidget size="S" />);
    expect(screen.getByRole('link', { name: 'Sybos-Übertrag' })).toHaveAttribute(
      'href',
      '/einsatz/fc1/sybos',
    );
    fireEvent.click(screen.getByRole('button', { name: 'PDF herunterladen' }));
    await waitFor(() => expect(screen.getByText(/konnte nicht erstellt werden/)).toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledWith('/api/einsatz/fc1/bericht');
    vi.unstubAllGlobals();
  });
});
