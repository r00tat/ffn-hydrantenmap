// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  firecallId: 'fc-start',
  addItemTarget: vi.fn(),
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
  useGasPointRecorder: vi.fn(),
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
});
