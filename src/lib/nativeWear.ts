import { Capacitor, registerPlugin } from '@capacitor/core';
import type { WearContext } from '../common/wearContext';

/**
 * Wear OS watch of the Android app (native plugin `Wear`, `WearPlugin.kt`,
 * docs/wear-os.md). Everything here is a no-op in the browser, on iOS and in
 * app versions older than the plugin.
 */
export interface WatchStatus {
  /** A Wear OS watch is reachable from this phone. */
  connected: boolean;
  /** The Einsatzkarte is installed on it. */
  installed: boolean;
}

interface WearPlugin {
  updateContext(options: { context: WearContext }): Promise<void>;
  clearContext(): Promise<void>;
  getWatchStatus(): Promise<WatchStatus>;
  openStoreOnWatch(): Promise<void>;
}

const PLUGIN_NAME = 'Wear';
const Wear = registerPlugin<WearPlugin>(PLUGIN_NAME);

function available(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable(PLUGIN_NAME);
}

export async function updateWearContext(context: WearContext): Promise<void> {
  if (!available()) return;
  await Wear.updateContext({ context });
}

/** On sign-out: the watch must not show or write to the firecall any longer. */
export async function clearWearContext(): Promise<void> {
  if (!available()) return;
  try {
    await Wear.clearContext();
  } catch (error) {
    console.warn('[Wear] clearing the context failed', error);
  }
}

export async function getWatchStatus(): Promise<WatchStatus> {
  if (!available()) return { connected: false, installed: false };
  try {
    return await Wear.getWatchStatus();
  } catch {
    // Phones without the Wear OS part of Google Play services.
    return { connected: false, installed: false };
  }
}

export async function openStoreOnWatch(): Promise<void> {
  if (!available()) return;
  await Wear.openStoreOnWatch();
}
