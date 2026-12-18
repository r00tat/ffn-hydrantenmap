import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getWidgetRegistration = vi.fn();
vi.mock('../../lib/nativeHomeScreen', () => ({
  getWidgetRegistration: () => getWidgetRegistration(),
}));
const registerWidgetDevice = vi.fn();
vi.mock('./widgetDeviceActions', () => ({
  registerWidgetDevice: (...args: unknown[]) => registerWidgetDevice(...args),
}));

import {
  SIGN_OUT_UNREGISTER_TIMEOUT_MS,
  unregisterWidgetDeviceBeforeSignOut,
} from './widgetDeviceSignOut';

beforeEach(() => {
  vi.clearAllMocks();
  getWidgetRegistration.mockResolvedValue({
    installationId: 'i1',
    token: 't1',
    widgets: ['atemschutz'],
  });
  registerWidgetDevice.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('unregisterWidgetDeviceBeforeSignOut', () => {
  it('meldet dieses Gerät ab', async () => {
    await unregisterWidgetDeviceBeforeSignOut();
    expect(registerWidgetDevice).toHaveBeenCalledWith({
      installationId: 'i1',
      token: 't1',
      firecallId: '',
      widgets: [],
    });
  });

  it('tut ohne Plugin nichts', async () => {
    getWidgetRegistration.mockResolvedValue(undefined);
    await unregisterWidgetDeviceBeforeSignOut();
    expect(registerWidgetDevice).not.toHaveBeenCalled();
  });

  it('schluckt Fehler', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    registerWidgetDevice.mockRejectedValue(new Error('offline'));
    await expect(unregisterWidgetDeviceBeforeSignOut()).resolves.toBeUndefined();
    warn.mockRestore();
  });

  it('wartet höchstens das Zeitlimit', async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    registerWidgetDevice.mockReturnValue(new Promise(() => {}));
    let done = false;
    void unregisterWidgetDeviceBeforeSignOut().then(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(SIGN_OUT_UNREGISTER_TIMEOUT_MS - 1);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toBe(true);
    warn.mockRestore();
  });
});
