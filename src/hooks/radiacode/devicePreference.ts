import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { RadiacodeDeviceRef } from './types';

const STORAGE_KEY = 'radiacode.defaultDevice';
// Getrennt vom Standardgerät: Wer trennt, will beim nächsten Start nicht
// verbunden werden, soll das Gerät aber beim nächsten „Verbinden" nicht neu
// suchen müssen. Fehlt der Schlüssel, gilt „an" — das bisherige Verhalten.
// Denselben Schlüssel schreibt RadiacodeForegroundService.disableAutoConnect().
const AUTO_CONNECT_KEY = 'radiacode.autoConnect';

interface KVStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

const webStore: KVStore = {
  async get(key) {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  },
  async set(key, value) {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, value);
  },
  async remove(key) {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(key);
  },
};

// In der Android-App die SharedPreferences: Der Foreground-Service schreibt
// `radiacode.autoConnect` beim Trennen aus der Notification selbst (dort lebt
// womöglich kein WebView mehr), und anders als beim localStorage geht ein Wert
// nicht verloren, wenn der Prozess kurz nach dem Trennen endet.
// Der localStorage bleibt Rückfall für Werte früherer Versionen.
const nativeStore: KVStore = {
  async get(key) {
    try {
      const { value } = await Preferences.get({ key });
      if (value != null) return value;
    } catch (err) {
      console.warn('[Radiacode/devicePreference] get failed', err);
    }
    return webStore.get(key);
  },
  async set(key, value) {
    try {
      await Preferences.set({ key, value });
    } catch (err) {
      console.warn('[Radiacode/devicePreference] set failed', err);
      await webStore.set(key, value);
    }
  },
  async remove(key) {
    await webStore.remove(key);
    try {
      await Preferences.remove({ key });
    } catch (err) {
      console.warn('[Radiacode/devicePreference] remove failed', err);
    }
  },
};

function getStore(): KVStore {
  return Capacitor.isNativePlatform() ? nativeStore : webStore;
}

export async function loadDefaultDevice(): Promise<RadiacodeDeviceRef | null> {
  const store = getStore();
  const raw = await store.get(STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as RadiacodeDeviceRef;
  } catch {
    return null;
  }
}

export async function saveDefaultDevice(device: RadiacodeDeviceRef): Promise<void> {
  const store = getStore();
  await store.set(STORAGE_KEY, JSON.stringify(device));
}

export async function clearDefaultDevice(): Promise<void> {
  const store = getStore();
  await store.remove(STORAGE_KEY);
}

export async function loadAutoConnect(): Promise<boolean> {
  const store = getStore();
  return (await store.get(AUTO_CONNECT_KEY)) !== 'false';
}

export async function saveAutoConnect(enabled: boolean): Promise<void> {
  const store = getStore();
  await store.set(AUTO_CONNECT_KEY, enabled ? 'true' : 'false');
}
