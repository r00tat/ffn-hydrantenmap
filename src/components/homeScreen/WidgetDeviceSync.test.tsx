// @vitest-environment jsdom
import { act, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getWidgetRegistration = vi.fn();
let changed: (() => void) | undefined;
vi.mock('../../lib/nativeHomeScreen', () => ({
  getWidgetRegistration: () => getWidgetRegistration(),
  onWidgetRegistrationChanged: (listener: () => void) => {
    changed = listener;
    return () => {
      changed = undefined;
    };
  },
}));
const registerWidgetDevice = vi.fn();
vi.mock('./widgetDeviceActions', () => ({
  registerWidgetDevice: (...args: unknown[]) => registerWidgetDevice(...args),
}));
let reconnect: (() => void)[] = [];
vi.mock('../../lib/connectivity', () => ({
  onReconnect: (cb: () => void) => {
    reconnect.push(cb);
    return () => {
      reconnect = reconnect.filter((c) => c !== cb);
    };
  },
}));
let firecallId = 'call1';
vi.mock('../../hooks/useFirecall', () => ({ useFirecallId: () => firecallId }));

import WidgetDeviceSync from './WidgetDeviceSync';

const registration = { installationId: 'i1', token: 't1', widgets: ['atemschutz'] };

async function flush() {
  await act(async () => {
    await Promise.resolve();
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  changed = undefined;
  reconnect = [];
  firecallId = 'call1';
  getWidgetRegistration.mockResolvedValue(registration);
  registerWidgetDevice.mockResolvedValue(undefined);
});

describe('WidgetDeviceSync', () => {
  it('meldet das Gerät mit dem gewählten Einsatz an', async () => {
    render(<WidgetDeviceSync />);
    await flush();
    expect(registerWidgetDevice).toHaveBeenCalledWith({ ...registration, firecallId: 'call1' });
  });

  it('meldet bei gleichen Daten nicht erneut an', async () => {
    const { rerender } = render(<WidgetDeviceSync />);
    await flush();
    rerender(<WidgetDeviceSync />);
    await flush();
    expect(registerWidgetDevice).toHaveBeenCalledTimes(1);
  });

  it('meldet bei neuem Token erneut an', async () => {
    render(<WidgetDeviceSync />);
    await flush();
    getWidgetRegistration.mockResolvedValue({ ...registration, token: 't2' });
    await act(async () => changed?.());
    await flush();
    expect(registerWidgetDevice).toHaveBeenCalledTimes(2);
    expect(registerWidgetDevice).toHaveBeenLastCalledWith(
      expect.objectContaining({ token: 't2' }),
    );
  });

  it('meldet bei anderem Einsatz erneut an', async () => {
    const { rerender } = render(<WidgetDeviceSync />);
    await flush();
    firecallId = 'call2';
    rerender(<WidgetDeviceSync />);
    await flush();
    expect(registerWidgetDevice).toHaveBeenCalledTimes(2);
    expect(registerWidgetDevice).toHaveBeenLastCalledWith(
      expect.objectContaining({ firecallId: 'call2' }),
    );
  });

  it('meldet ohne Token nicht an', async () => {
    getWidgetRegistration.mockResolvedValue({ ...registration, token: '' });
    render(<WidgetDeviceSync />);
    await flush();
    expect(registerWidgetDevice).not.toHaveBeenCalled();
  });

  it('meldet ohne gewählten Einsatz nicht an', async () => {
    firecallId = 'unknown';
    render(<WidgetDeviceSync />);
    await flush();
    expect(registerWidgetDevice).not.toHaveBeenCalled();
  });

  it('meldet ab, wenn keine Widgets mehr da sind — auch ohne gewählten Einsatz', async () => {
    firecallId = 'unknown';
    getWidgetRegistration.mockResolvedValue({ ...registration, widgets: [] });
    render(<WidgetDeviceSync />);
    await flush();
    expect(registerWidgetDevice).toHaveBeenCalledWith({
      installationId: 'i1',
      token: 't1',
      firecallId: '',
      widgets: [],
    });
  });

  it('meldet ab, auch wenn noch kein Token da ist', async () => {
    getWidgetRegistration.mockResolvedValue({ ...registration, token: '', widgets: [] });
    render(<WidgetDeviceSync />);
    await flush();
    expect(registerWidgetDevice).toHaveBeenCalledWith(
      expect.objectContaining({ installationId: 'i1', widgets: [], firecallId: '' }),
    );
  });

  it('versucht eine gescheiterte Anmeldung beim Reconnect erneut', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    registerWidgetDevice.mockRejectedValueOnce(new Error('offline'));
    render(<WidgetDeviceSync />);
    await flush();
    expect(registerWidgetDevice).toHaveBeenCalledTimes(1);
    await act(async () => {
      for (const cb of reconnect) cb();
    });
    await flush();
    expect(registerWidgetDevice).toHaveBeenCalledTimes(2);
    expect(registerWidgetDevice).toHaveBeenLastCalledWith({ ...registration, firecallId: 'call1' });
    warn.mockRestore();
  });

  it('meldet nach erfolgreicher Anmeldung beim Reconnect nicht erneut an', async () => {
    render(<WidgetDeviceSync />);
    await flush();
    await act(async () => {
      for (const cb of reconnect) cb();
    });
    await flush();
    expect(registerWidgetDevice).toHaveBeenCalledTimes(1);
  });

  it('meldet das Zusagen-Widget auch ohne gewählten Einsatz an', async () => {
    firecallId = 'unknown';
    getWidgetRegistration.mockResolvedValue({ ...registration, widgets: ['zusagen'] });
    render(<WidgetDeviceSync />);
    await flush();
    expect(registerWidgetDevice).toHaveBeenCalledWith({
      installationId: 'i1',
      token: 't1',
      firecallId: '',
      widgets: ['zusagen'],
    });
  });

  it('meldet beide Widgets mit dem gewählten Einsatz an', async () => {
    getWidgetRegistration.mockResolvedValue({
      ...registration,
      widgets: ['atemschutz', 'zusagen'],
    });
    render(<WidgetDeviceSync />);
    await flush();
    expect(registerWidgetDevice).toHaveBeenCalledWith({
      installationId: 'i1',
      token: 't1',
      firecallId: 'call1',
      widgets: ['atemschutz', 'zusagen'],
    });
  });

  it('meldet ohne gewählten Einsatz nur das Zusagen-Widget an', async () => {
    firecallId = 'unknown';
    getWidgetRegistration.mockResolvedValue({
      ...registration,
      widgets: ['atemschutz', 'zusagen'],
    });
    render(<WidgetDeviceSync />);
    await flush();
    expect(registerWidgetDevice).toHaveBeenCalledWith(
      expect.objectContaining({ firecallId: '', widgets: ['zusagen'] }),
    );
  });

  it('meldet das Zusagen-Widget beim Wechsel des Einsatzes nicht erneut an', async () => {
    getWidgetRegistration.mockResolvedValue({ ...registration, widgets: ['zusagen'] });
    const { rerender } = render(<WidgetDeviceSync />);
    await flush();
    firecallId = 'call2';
    rerender(<WidgetDeviceSync />);
    await flush();
    expect(registerWidgetDevice).toHaveBeenCalledTimes(1);
  });
});
