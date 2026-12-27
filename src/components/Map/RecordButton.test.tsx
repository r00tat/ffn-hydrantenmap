// @vitest-environment jsdom
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl as render } from '../../test-utils/intlRender';
import type { TrackStartConfig, TrackStartDialogProps } from './TrackStartDialog';

const mocks = vi.hoisted(() => ({
  dialog: null as unknown,
  addItem: vi.fn(),
  startGasRecording: vi.fn(),
  startRadiacodeRecording: vi.fn(),
  showSnackbar: vi.fn(),
  gas: {} as object,
  gps: {} as object,
}));
vi.mock('./TrackStartDialog', () => ({
  default: (props: unknown) => {
    mocks.dialog = props;
    return null;
  },
}));
vi.mock('./GasLiveWidget', () => ({ default: () => null }));
vi.mock('./RadiacodeLiveWidget', () => ({ default: () => null }));
vi.mock('../../hooks/radiacode/devicePreference', () => ({
  loadDefaultDevice: async () => null,
}));
vi.mock('../../hooks/radiacode/radiacodeDemo', () => ({
  useRadiacodeDemo: () => ({ enabled: false }),
}));
vi.mock('../../hooks/useFirecall', () => ({ useFirecallId: () => 'fc1' }));
vi.mock('../../hooks/useFirecallItemAdd', () => ({ default: () => mocks.addItem }));
vi.mock('../../hooks/useFirecallLayers', () => ({ useFirecallLayersSorted: () => [] }));
vi.mock('../providers/GasDetectorProvider', () => ({ useGasDetector: () => mocks.gas }));
vi.mock('../providers/GpsProvider', () => ({
  useGpsProvider: () => ({
    isRecording: false,
    tracks: {},
    startRadiacodeRecording: mocks.startRadiacodeRecording,
    startGasRecording: mocks.startGasRecording,
    ...mocks.gps,
  }),
}));
vi.mock('../providers/PositionProvider', () => ({
  usePositionContext: () => [{ lat: 47.9, lng: 16.8 }, true, undefined, vi.fn(), false],
}));
vi.mock('../providers/RadiacodeProvider', () => ({
  useRadiacode: () => ({ status: 'idle', scan: vi.fn(), connectDevice: vi.fn() }),
}));
vi.mock('../providers/SnackbarProvider', () => ({ useSnackbar: () => mocks.showSnackbar }));

import RecordButton from './RecordButton';

const dialog = () => mocks.dialog as TrackStartDialogProps;
const NEW_LAYER: TrackStartConfig = {
  mode: 'gas',
  layer: null,
  gasLayer: { type: 'new', name: 'Messung' },
  sampleRate: 'normal',
  device: null,
};

async function show(gas: object = {}) {
  mocks.gas = {
    support: 'supported',
    status: 'connected',
    device: { id: 'd', name: 'X-am' },
    reading: { channels: [] },
    error: null,
    failure: null,
    connect: vi.fn(),
    ...gas,
  };
  await act(async () => void render(<RecordButton />));
}
const start = (config: TrackStartConfig) =>
  act(async () => {
    await dialog().onStart(config);
  });

describe('RecordButton — gas measurement', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.addItem.mockResolvedValue({ id: 'new-layer' });
    mocks.startGasRecording.mockResolvedValue(undefined);
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('records into the layer it has created', async () => {
    await show();
    await start(NEW_LAYER);
    expect(mocks.addItem).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Messung', layerType: 'gas' }),
    );
    expect(mocks.startGasRecording).toHaveBeenCalledWith('new-layer', 'normal');
    expect(mocks.showSnackbar).not.toHaveBeenCalled();
  });

  it('tells the user when the recording cannot be started', async () => {
    mocks.startGasRecording.mockRejectedValue(new Error('no gas detector connected'));
    await show();
    await start({ ...NEW_LAYER, gasLayer: { type: 'existing', id: 'l' } });
    expect(mocks.showSnackbar).toHaveBeenCalledWith(
      'Die Aufzeichnung konnte nicht gestartet werden.',
      'error',
    );
  });

  it('records with both devices, and with one if the other fails', async () => {
    const device = { id: 'r', name: 'RC', serial: '1' };
    mocks.addItem.mockImplementation(async (layer: { layerType: string }) => ({ id: layer.layerType }));
    mocks.startGasRecording.mockRejectedValue(new Error('gone'));
    await show();
    await start({ ...NEW_LAYER, mode: 'both', layer: { type: 'new', name: 'Strahlung' }, device });
    expect(mocks.startGasRecording).toHaveBeenCalledWith('gas', 'normal');
    expect(mocks.startRadiacodeRecording).toHaveBeenCalledWith(device, 'radiacode', 'normal');
  });

  it.each([
    [{ support: 'unsupported', status: 'idle' }, /kein Bluetooth/, false],
    [{ support: 'appOutdated', status: 'idle' }, /Aktualisiere die App/, false],
    [{ status: 'idle', failure: 'pairingFailed' }, /Kopplung fehlgeschlagen/, true],
    [{ status: 'error', error: 'weg' }, /^weg$/, true],
  ])('passes the reason to the dialog: %o', async (gas, problem, supported) => {
    await show(gas);
    expect(dialog().gas).toMatchObject({ busy: false, supported });
    expect(dialog().gas?.problem).toMatch(problem);
  });
});

describe('RecordButton — pause', () => {
  const pauseRecording = vi.fn();
  const resumeRecording = vi.fn();
  const showWith = async (gps: object) => {
    mocks.gps = { isRecording: true, canPause: true, pauseRecording, resumeRecording, ...gps };
    await show();
  };
  const click = (name: string) =>
    act(async () => void fireEvent.click(screen.getByRole('button', { name })));

  beforeEach(() => {
    vi.clearAllMocks();
    pauseRecording.mockResolvedValue(undefined);
    resumeRecording.mockResolvedValue(undefined);
  });
  afterEach(() => {
    mocks.gps = {};
  });

  it('pauses a running recording', async () => {
    await showWith({ isPaused: false });
    await click('Aufzeichnung pausieren');
    expect(pauseRecording).toHaveBeenCalled();
  });

  it('resumes a paused recording', async () => {
    await showWith({ isPaused: true });
    await click('Aufzeichnung fortsetzen');
    expect(resumeRecording).toHaveBeenCalled();
  });

  it('offers no pause where the app cannot pause', async () => {
    await showWith({ canPause: false });
    expect(screen.queryByRole('button', { name: /pausieren/ })).toBeNull();
  });
});
