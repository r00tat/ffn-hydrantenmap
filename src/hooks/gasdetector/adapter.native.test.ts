import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  handlers: {} as Record<string, (event: unknown) => void>,
  getState: vi.fn(),
}));
vi.mock('@capacitor-community/bluetooth-le', () => ({ BleClient: {} }));
vi.mock('../../lib/permissions', () => ({}));
vi.mock('./plugin', () => ({
  isGasDetectorPluginAvailable: () => true,
  removeWhenReady: () => () => {},
  GasDetector: {
    getState: mocks.getState,
    addListener: (event: string, handler: (event: unknown) => void) => {
      mocks.handlers[event] = handler;
    },
  },
}));

import { nativeGasDetectorAdapter } from './adapter.native';

describe('native gas detector adapter', () => {
  beforeEach(() => mocks.getState.mockResolvedValue({ state: 'disconnected' }));

  it('passes on why the service gave up', async () => {
    const onStatus = vi.fn();
    nativeGasDetectorAdapter.subscribe({ onStatus, onReading: vi.fn() });
    await Promise.resolve();
    mocks.handlers.connectionState({ state: 'disconnected', failure: 'noChannels' });
    expect(onStatus).toHaveBeenLastCalledWith('idle', 'noChannels');
    mocks.handlers.connectionState({ state: 'connected' });
    expect(onStatus).toHaveBeenLastCalledWith('connected', undefined);
  });

  it('turns a missing value into null, never into 0', () => {
    const onReading = vi.fn();
    nativeGasDetectorAdapter.subscribe({ onStatus: vi.fn(), onReading });
    mocks.handlers.reading({ timestamp: 1, channels: [{ id: 0, gas: 'CO' }] });
    expect(onReading.mock.calls[0][0].channels[0].value).toBeNull();
  });
});
