// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  firecallId: 'fc-start',
  addItemTarget: vi.fn(),
  gasRecorder: vi.fn(),
  native: false,
  pause: vi.fn(),
  resume: vi.fn(),
  onChange: undefined as ((state: object) => void) | undefined,
  onStop: undefined as (() => void) | undefined,
  radiacodeRecorder: vi.fn(),
}));
vi.mock('../../hooks/recording/recordingControl', () => ({
  isPauseSupported: () => true,
  isRecordingPluginAvailable: () => mocks.native,
  Recording: {
    getState: async () => ({ paused: false }),
    pause: mocks.pause,
    resume: mocks.resume,
    addListener: async (_: string, handler: (state: object) => void) => {
      mocks.onChange = handler;
      return { remove: async () => undefined };
    },
  },
}));
vi.mock('../../hooks/useFirecall', () => ({ useFirecallId: () => mocks.firecallId }));
vi.mock('../../hooks/useFirecallItemAdd', () => ({
  default: (target?: string | null) => {
    mocks.addItemTarget(target);
    return vi.fn();
  },
}));
vi.mock('../../hooks/useFirebaseLogin', () => ({ default: () => ({ email: '' }) }));
vi.mock('../../hooks/useStationWeather', () => ({ default: () => null }));
vi.mock('../../hooks/recording/useGpsLineRecorder', () => ({
  useGpsLineRecorder: () => ({ startRecording: vi.fn(), stopRecording: vi.fn() }),
}));
vi.mock('../../hooks/recording/useRadiacodePointRecorder', () => ({
  useRadiacodePointRecorder: (params: { active: boolean; layerId: string }) =>
    mocks.radiacodeRecorder(params.active, params.layerId),
}));
vi.mock('../../hooks/recording/useGasPointRecorder', () => ({
  useGasPointRecorder: (params: { active: boolean }) => mocks.gasRecorder(params.active),
}));
vi.mock('../../hooks/radiacode/useNotificationStopListener', () => ({
  useNotificationStopListener: (onStop: () => void) => {
    mocks.onStop = onStop;
  },
}));
vi.mock('./RadiacodeProvider', () => ({
  useRadiacode: () => ({ measurement: null, device: null }),
}));
vi.mock('./GasDetectorProvider', () => ({
  useGasDetector: () => ({ reading: null, device: null }),
}));
vi.mock('./PositionProvider', () => ({
  usePositionContext: () => [{ lat: 47.9, lng: 16.8 }, true],
}));

import { GpsProvider, GpsProviderContextValue, useGpsProvider } from './GpsProvider';

/** Of the last render: one for the Radiacode, one for the gas detector. */
const targets = () => mocks.addItemTarget.mock.calls.slice(-2).map(([target]) => target);

describe('GpsProvider', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.firecallId = 'fc-start';
    mocks.native = false;
  });

  it.each<[string, (gps: GpsProviderContextValue) => Promise<void>]>([
    ['gas', (gps) => gps.startGasRecording('l', 'normal')],
    [
      'radiacode',
      (gps) => gps.startRadiacodeRecording({ id: 'r', name: 'R', serial: '1' }, 'l', 'normal'),
    ],
  ])('keeps a %s recording in the firecall it was started in', async (_, start) => {
    const { result, rerender } = renderHook(() => useGpsProvider(), {
      wrapper: ({ children }: { children: ReactNode }) => <GpsProvider>{children}</GpsProvider>,
    });
    await act(() => start(result.current));
    mocks.firecallId = 'fc-new';
    rerender();
    expect(targets()).toContain('fc-start');

    await act(() => result.current.stopRecording());
    expect(targets()).toEqual([null, null]);
  });

  const setup = () =>
    renderHook(() => useGpsProvider(), {
      wrapper: ({ children }: { children: ReactNode }) => <GpsProvider>{children}</GpsProvider>,
    });

  it('writes no points while paused and none is paused after a new start', async () => {
    const { result } = setup();
    await act(() => result.current.startGasRecording('l', 'normal'));
    expect(mocks.gasRecorder).toHaveBeenLastCalledWith(true);

    await act(() => result.current.pauseRecording());
    expect(result.current).toMatchObject({ isRecording: true, isPaused: true });
    expect(mocks.gasRecorder).toHaveBeenLastCalledWith(false);

    await act(() => result.current.resumeRecording());
    expect(mocks.gasRecorder).toHaveBeenLastCalledWith(true);

    await act(() => result.current.pauseRecording());
    await act(() => result.current.stopRecording());
    await act(() => result.current.startGasRecording('l', 'normal'));
    expect(result.current.isPaused).toBe(false);
  });

  it('stays unpaused when the app refuses', async () => {
    mocks.native = true;
    mocks.pause.mockRejectedValue(new Error('no service'));
    const { result } = setup();
    await act(async () => {
      await expect(result.current.pauseRecording()).rejects.toThrow('no service');
    });
    expect(result.current.isPaused).toBe(false);
  });

  it('follows a recording that the watch controls', async () => {
    mocks.native = true;
    const { result } = setup();
    await act(async () => undefined);
    act(() =>
      mocks.onChange!({ mode: 'radiacode', paused: true, firecallId: 'fc-watch', layerId: 'l1' }),
    );
    expect(result.current).toMatchObject({
      isPaused: true, isRecording: true, tracks: { radiacode: { layerId: 'l1' } },
    });
    expect(targets()).toEqual(['fc-watch', null]);

    act(() => mocks.onChange!({ paused: false }));
    expect(result.current).toMatchObject({ tracks: {}, isPaused: false, isRecording: false });
  });

  const RADIACODE = { id: 'r', name: 'R', serial: '1' };
  const startBoth = async (gps: () => GpsProviderContextValue) => {
    await act(() => gps().startGasRecording('gas-layer', 'normal'));
    await act(() => gps().startRadiacodeRecording(RADIACODE, 'rc-layer', 'normal'));
  };

  it('records with both devices, each in its own layer', async () => {
    const { result } = setup();
    await startBoth(() => result.current);
    expect(result.current.tracks).toMatchObject({
      gas: { layerId: 'gas-layer' },
      radiacode: { layerId: 'rc-layer' },
    });
    expect(mocks.gasRecorder).toHaveBeenLastCalledWith(true);
    expect(mocks.radiacodeRecorder).toHaveBeenLastCalledWith(true, 'rc-layer');

    await act(() => result.current.stopRecording());
    expect(result.current.tracks).toEqual({});
  });

  it('ends only the Radiacode when its notification asks for it', async () => {
    const { result } = setup();
    await startBoth(() => result.current);
    await act(async () => mocks.onStop!());
    expect(Object.keys(result.current.tracks)).toEqual(['gas']);
  });

  it('follows both recordings of the app', async () => {
    mocks.native = true;
    const { result } = setup();
    await act(async () => undefined);
    const radiacode = { mode: 'radiacode', paused: true, firecallId: 'fc', layerId: 'a' };
    const gas = { mode: 'gas', paused: false, firecallId: 'fc', layerId: 'b' };
    act(() => mocks.onChange!({ ...radiacode, recordings: [radiacode, gas] }));
    expect(result.current).toMatchObject({
      tracks: { radiacode: { layerId: 'a' }, gas: { layerId: 'b' } },
      isPaused: false,
      canPause: true,
    });
    act(() => mocks.onChange!({ ...gas, recordings: [gas] }));
    expect(Object.keys(result.current.tracks)).toEqual(['gas']);
  });

  it('keeps the gas recording an older app does not report, but cannot pause it', async () => {
    mocks.native = true;
    const { result } = setup();
    await act(async () => undefined);
    await startBoth(() => result.current);
    act(() =>
      mocks.onChange!({ mode: 'radiacode', paused: false, firecallId: 'fc', layerId: 'rc-layer' }),
    );
    expect(result.current.tracks.gas?.layerId).toBe('gas-layer');
    expect(result.current.canPause).toBe(false);
  });
});
