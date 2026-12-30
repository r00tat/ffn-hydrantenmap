// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../../test-utils/intlRender';
import { DashboardProvider } from '../dashboardContext';

const mocks = vi.hoisted(() => ({
  gas: {} as object,
  radiacode: {} as object,
  items: [] as unknown[],
  recording: {} as object,
  toggle: vi.fn(),
  connect: vi.fn(),
  disconnect: vi.fn(),
}));
vi.mock('../../providers/GasDetectorProvider', () => ({ useGasDetector: () => mocks.gas }));
vi.mock('../../providers/RadiacodeProvider', () => ({ useRadiacode: () => mocks.radiacode }));
vi.mock('../../firebase/firestoreHooks', () => ({ useFirecallItems: () => mocks.items }));
vi.mock('../../../hooks/useFirecallLayers', () => ({
  useFirecallLayers: () => ({
    g1: { id: 'g1', name: 'Gas', layerType: 'gas' },
    r1: { id: 'r1', name: 'Strahlung', layerType: 'radiacode' },
  }),
}));
vi.mock('../../Map/useRecordingControl', () => ({
  default: () => ({
    isRecording: false,
    isPaused: false,
    canPause: true,
    tracks: {},
    isPositionPending: false,
    toggle: mocks.toggle,
    togglePause: vi.fn(),
    dialog: null,
    ...mocks.recording,
  }),
}));
vi.mock('../../pages/Gasmessung', () => ({ default: () => <p>gas page</p> }));
vi.mock('../../pages/Dosimetrie', () => ({ default: () => <p>radiation page</p> }));
vi.mock('../../pages/GasDiaryButton', () => ({ default: () => null }));
vi.mock('../../pages/RadiationDiaryButton', () => ({ default: () => null }));
vi.mock('../../pages/RadiacodeConnectionControls', () => ({
  useRadiacodeStatusLabel: () => (status: string) => status,
}));

import GasMeasurementWidget from './GasMeasurementWidget';
import RadiationMeasurementWidget from './RadiationMeasurementWidget';

const show = (widget: React.ReactElement, canWrite = true) =>
  renderWithIntl(
    <DashboardProvider
      value={{
        firecall: { id: 'fc1', name: 'Übung' },
        alarms: undefined,
        canWrite,
        patchFirecall: vi.fn(),
      }}
    >
      {widget}
    </DashboardProvider>,
  );

const channel = (ageMs: number, state = 0) => ({
  id: 1,
  gas: 'CH4',
  unit: '%UEG',
  value: 12,
  decimals: 0,
  state,
  updatedAt: Date.now() - ageMs,
});
const recorded = (layer: string, fieldData: object) => ({
  id: 'p1',
  type: 'marker',
  name: 'CH4 7 %UEG',
  layer,
  datum: '2026-12-30T10:00:00Z',
  fieldData,
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.items = [];
  mocks.recording = {};
  mocks.gas = {
    support: 'supported',
    status: 'idle',
    device: null,
    reading: null,
    error: null,
    failure: null,
    connect: mocks.connect,
    disconnect: mocks.disconnect,
  };
  mocks.radiacode = {
    status: 'idle',
    device: null,
    measurement: null,
    error: null,
    connect: mocks.connect,
    disconnect: mocks.disconnect,
  };
});

describe('GasMeasurementWidget', () => {
  const connected = (channels: object[]) => {
    mocks.gas = {
      ...mocks.gas,
      status: 'connected',
      device: { name: 'X-am' },
      reading: { channels },
    };
  };

  it('shows live values with their alarm', () => {
    connected([channel(0, 0x0003)]);
    show(<GasMeasurementWidget size="S" />);
    expect(screen.getByText('CH4 12 %UEG A1')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Trennen' }));
    expect(mocks.disconnect).toHaveBeenCalled();
  });

  it('shows no value once the reading has expired', () => {
    connected([channel(20_000)]);
    show(<GasMeasurementWidget size="S" />);
    expect(screen.getByText('CH4 — %UEG')).toBeInTheDocument();
  });

  it('shows the recorded points without an own device', () => {
    mocks.gas = { ...mocks.gas, support: 'unsupported' };
    mocks.items = [recorded('g1', { status: 'CH4: A1', device: 'X-am B' })];
    show(<GasMeasurementWidget size="S" />);
    expect(screen.getByText('CH4 7 %UEG')).toBeInTheDocument();
    expect(screen.getByText('CH4: A1')).toBeInTheDocument();
    expect(screen.getByText(/30\.12\..*X-am B/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Verbinden' })).toBeNull();
  });

  it('records only with write access', () => {
    const { unmount } = show(<GasMeasurementWidget size="S" />);
    fireEvent.click(screen.getByRole('button', { name: 'Aufzeichnung auf der Karte starten' }));
    expect(mocks.toggle).toHaveBeenCalled();
    unmount();
    show(<GasMeasurementWidget size="S" />, false);
    expect(screen.queryByRole('button', { name: /Aufzeichnung/ })).toBeNull();
  });

  it('offers to stop and pause a running recording', () => {
    mocks.recording = { isRecording: true, tracks: { gas: {} } };
    show(<GasMeasurementWidget size="L" />);
    expect(screen.getByText('gas page')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Laufende Aufzeichnung stoppen' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Aufzeichnung pausieren' })).toBeEnabled();
  });
});

describe('RadiationMeasurementWidget', () => {
  const measure = (ageMs: number) => {
    mocks.radiacode = {
      ...mocks.radiacode,
      status: 'connected',
      measurement: { dosisleistung: 0.12, cps: 8, timestamp: Date.now() - ageMs },
    };
  };

  it('shows the current dose rate', () => {
    measure(0);
    show(<RadiationMeasurementWidget size="S" />);
    expect(screen.getByText('0.12 µSv/h')).toBeInTheDocument();
  });

  it('does not show an old value as the current one', () => {
    measure(20_000);
    show(<RadiationMeasurementWidget size="S" />);
    expect(screen.queryByText(/0\.12/)).toBeNull();
    expect(screen.getByText('–')).toBeInTheDocument();
  });

  it('connects, and shows the last recorded dose rate until then', () => {
    mocks.items = [recorded('r1', { dosisleistung: 3.5, device: 'RC' })];
    show(<RadiationMeasurementWidget size="M" />);
    expect(screen.getByText('3.50 µSv/h')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Verbinden' }));
    expect(mocks.connect).toHaveBeenCalled();
  });
});
