// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GasDetectorAdapter,
  GasDetectorListener,
} from '../../hooks/gasdetector/adapter';
import { GasReading } from '../../hooks/gasdetector/types';

const prefs = vi.hoisted(() => ({
  loadAutoConnectDevice: vi.fn(),
  rememberDevice: vi.fn(async () => {}),
  disableAutoConnect: vi.fn(async () => {}),
}));
vi.mock('../../hooks/gasdetector/devicePreference', () => prefs);

import { GasDetectorProvider, useGasDetector } from './GasDetectorProvider';

const DEVICE = { id: 'd', name: 'X-am 2800' };
const READING: GasReading = {
  timestamp: 1,
  deviceError: false,
  deviceWarning: false,
  channels: [
    { id: 0, gas: 'CO', cas: '', unit: 'ppm', value: 3, decimals: 0, state: 0, updatedAt: 1 },
  ],
};

function setup(partial: Partial<GasDetectorAdapter> = {}) {
  let listener!: GasDetectorListener;
  const adapter: GasDetectorAdapter = {
    canAutoConnect: true,
    support: () => 'supported',
    requestDevice: vi.fn(async () => DEVICE),
    connect: vi.fn(async () => {}),
    disconnect: vi.fn(async () => {}),
    getActiveDevice: vi.fn(async () => null),
    subscribe: (l) => {
      listener = l;
      return () => {};
    },
    ...partial,
  };
  const { result } = renderHook(() => useGasDetector(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <GasDetectorProvider adapter={adapter}>{children}</GasDetectorProvider>
    ),
  });
  return { adapter, result, listener: () => listener };
}

describe('GasDetectorProvider', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prefs.loadAutoConnectDevice.mockResolvedValue(null);
  });

  it('hides the reading as soon as the connection is gone', async () => {
    const { result, listener } = setup();
    act(() => {
      listener().onStatus('connected');
      listener().onReading(READING);
    });
    expect(result.current.reading?.channels[0].value).toBe(3);
    expect(result.current.history[0].values).toEqual({ co_ppm: 3 });
    act(() => listener().onStatus('reconnecting'));
    expect(result.current.reading).toBeNull();
    await act(async () => {});
  });

  it('remembers a device only once it is connected', async () => {
    const { result, adapter, listener } = setup();
    await act(() => result.current.connect());
    expect(adapter.connect).toHaveBeenCalledWith(DEVICE);
    // On Android `connect` resolves before the pairing.
    act(() => listener().onStatus('idle', 'pairingFailed'));
    expect(prefs.rememberDevice).not.toHaveBeenCalled();
    expect(result.current.failure).toBe('pairingFailed');
    act(() => listener().onStatus('connected'));
    expect(prefs.rememberDevice).toHaveBeenCalledWith(DEVICE);
    expect(result.current.failure).toBeNull();
    act(() => listener().onStatus('idle'));

    vi.spyOn(console, 'error').mockImplementation(() => {});
    prefs.rememberDevice.mockClear();
    vi.mocked(adapter.connect).mockRejectedValueOnce(new Error('weg'));
    await act(() => result.current.connect());
    expect(result.current.error).toBe('weg');
    expect(prefs.rememberDevice).not.toHaveBeenCalled();
  });

  it('connects to the remembered device on start', async () => {
    prefs.loadAutoConnectDevice.mockResolvedValue(DEVICE);
    const { adapter } = setup();
    await waitFor(() => expect(adapter.connect).toHaveBeenCalledWith(DEVICE));
  });

  it('adopts a running service instead of connecting again', async () => {
    prefs.loadAutoConnectDevice.mockResolvedValue(DEVICE);
    const { adapter, result } = setup({ getActiveDevice: async () => DEVICE });
    await waitFor(() => expect(result.current.device).toEqual(DEVICE));
    expect(adapter.connect).not.toHaveBeenCalled();
    expect(result.current.resumed).toBe(true);
  });

  it('switches auto-connect off on disconnect', async () => {
    const { result, adapter } = setup();
    await act(() => result.current.disconnect());
    expect(prefs.disableAutoConnect).toHaveBeenCalled();
    expect(adapter.disconnect).toHaveBeenCalled();
  });
});
