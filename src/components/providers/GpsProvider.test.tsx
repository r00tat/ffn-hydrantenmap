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
  useRadiacodePointRecorder: vi.fn(),
}));
vi.mock('../../hooks/recording/useGasPointRecorder', () => ({
  useGasPointRecorder: (params: { active: boolean }) => mocks.gasRecorder(params.active),
}));
vi.mock('../../hooks/radiacode/useNotificationStopListener', () => ({
  useNotificationStopListener: vi.fn(),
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
    expect(mocks.addItemTarget).toHaveBeenLastCalledWith('fc-start');

    await act(() => result.current.stopRecording());
    expect(mocks.addItemTarget).toHaveBeenLastCalledWith(null);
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
      mode: 'radiacode', isPaused: true, isRecording: true, layerId: 'l1',
    });
    expect(mocks.addItemTarget).toHaveBeenLastCalledWith('fc-watch');

    act(() => mocks.onChange!({ paused: false }));
    expect(result.current).toMatchObject({ mode: null, isPaused: false, isRecording: false });
  });
});
