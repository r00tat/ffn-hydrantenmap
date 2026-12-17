// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prefs, preferences } = vi.hoisted(() => {
  const prefs = new Map<string, string>();
  return {
    prefs,
    preferences: {
      get: vi.fn(async ({ key }: { key: string }) => ({
        value: prefs.get(key) ?? null,
      })),
      set: vi.fn(async ({ key, value }: { key: string; value: string }) => {
        prefs.set(key, value);
      }),
      remove: vi.fn(async ({ key }: { key: string }) => {
        prefs.delete(key);
      }),
    },
  };
});

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true },
}));
vi.mock('@capacitor/preferences', () => ({ Preferences: preferences }));

import {
  clearDefaultDevice,
  loadAutoConnect,
  loadDefaultDevice,
  saveAutoConnect,
  saveDefaultDevice,
} from './devicePreference';

const device = { id: 'abc', name: 'RC-102', serial: 'SN1' };

describe('devicePreference in der Android-App', () => {
  let web: Record<string, string> = {};

  beforeEach(() => {
    web = {};
    prefs.clear();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => web[key] ?? null,
      setItem: (key: string, value: string) => {
        web[key] = value;
      },
      removeItem: (key: string) => {
        delete web[key];
      },
    });
  });

  it('speichert in den nativen Preferences statt im localStorage', async () => {
    await saveAutoConnect(false);
    expect(prefs.get('radiacode.autoConnect')).toBe('false');
    expect(await loadAutoConnect()).toBe(false);
  });

  it('übernimmt das nativ beim Trennen gesetzte „aus", auch gegen einen alten Web-Wert', async () => {
    web['radiacode.autoConnect'] = 'true';
    prefs.set('radiacode.autoConnect', 'false');
    expect(await loadAutoConnect()).toBe(false);
  });

  it('liest Werte früherer Versionen weiter aus dem localStorage', async () => {
    web['radiacode.defaultDevice'] = JSON.stringify(device);
    web['radiacode.autoConnect'] = 'false';
    expect(await loadDefaultDevice()).toEqual(device);
    expect(await loadAutoConnect()).toBe(false);
  });

  it('löscht das Standardgerät an beiden Orten', async () => {
    web['radiacode.defaultDevice'] = JSON.stringify(device);
    await saveDefaultDevice(device);
    await clearDefaultDevice();
    expect(await loadDefaultDevice()).toBeNull();
  });

  it('fällt auf den localStorage zurück, wenn das Plugin fehlt', async () => {
    preferences.set.mockRejectedValueOnce(new Error('not implemented'));
    preferences.get.mockRejectedValueOnce(new Error('not implemented'));
    await saveAutoConnect(false);
    expect(await loadAutoConnect()).toBe(false);
  });
});
