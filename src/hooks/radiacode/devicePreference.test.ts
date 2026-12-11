// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearDefaultDevice,
  loadAutoConnect,
  loadDefaultDevice,
  saveAutoConnect,
  saveDefaultDevice,
} from './devicePreference';

describe('devicePreference', () => {
  let store: Record<string, string> = {};

  beforeEach(() => {
    store = {};
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store[key] || null,
      setItem: (key: string, value: string) => { store[key] = value; },
      removeItem: (key: string) => { delete store[key]; },
      clear: () => { store = {}; },
    });
  });

  it('returns null when no device saved', async () => {
    expect(await loadDefaultDevice()).toBeNull();
  });

  it('persists and loads device', async () => {
    await saveDefaultDevice({ id: 'abc', name: 'RC-102', serial: 'SN1' });
    expect(await loadDefaultDevice()).toMatchObject({ id: 'abc', serial: 'SN1' });
  });

  it('overwrites existing device on save', async () => {
    await saveDefaultDevice({ id: 'abc', name: 'A', serial: 'SN1' });
    await saveDefaultDevice({ id: 'xyz', name: 'B', serial: 'SN2' });
    expect((await loadDefaultDevice())?.id).toBe('xyz');
  });

  it('clearDefaultDevice removes stored device', async () => {
    await saveDefaultDevice({ id: 'abc', name: 'A', serial: 'SN1' });
    await clearDefaultDevice();
    expect(await loadDefaultDevice()).toBeNull();
  });

  it('verbindet automatisch, solange nichts gespeichert ist', async () => {
    expect(await loadAutoConnect()).toBe(true);
  });

  it('merkt sich, dass nach dem Trennen nicht mehr automatisch verbunden wird', async () => {
    await saveAutoConnect(false);
    expect(await loadAutoConnect()).toBe(false);
  });

  it('schaltet die automatische Verbindung wieder ein', async () => {
    await saveAutoConnect(false);
    await saveAutoConnect(true);
    expect(await loadAutoConnect()).toBe(true);
  });

  it('löscht das Standardgerät nicht, wenn die automatische Verbindung aus ist', async () => {
    await saveDefaultDevice({ id: 'abc', name: 'A', serial: 'SN1' });
    await saveAutoConnect(false);
    expect((await loadDefaultDevice())?.id).toBe('abc');
  });
});
