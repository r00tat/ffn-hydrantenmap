import { Preferences } from '@capacitor/preferences';
import { GasDetectorDeviceRef } from './types';

const DEVICE_KEY = 'gasdetector.device';
// GasDetectorService.kt writes "false" here when the user disconnects from the
// notification while no page is running.
const AUTO_CONNECT_KEY = 'gasdetector.autoConnect';

/** Device to connect to on start, `null` after a deliberate disconnect. */
export async function loadAutoConnectDevice(): Promise<GasDetectorDeviceRef | null> {
  const { value: enabled } = await Preferences.get({ key: AUTO_CONNECT_KEY });
  if (enabled !== 'true') return null;
  const { value } = await Preferences.get({ key: DEVICE_KEY });
  if (!value) return null;
  try {
    return JSON.parse(value) as GasDetectorDeviceRef;
  } catch {
    return null;
  }
}

export async function rememberDevice(device: GasDetectorDeviceRef): Promise<void> {
  await Preferences.set({ key: DEVICE_KEY, value: JSON.stringify(device) });
  await Preferences.set({ key: AUTO_CONNECT_KEY, value: 'true' });
}

export async function disableAutoConnect(): Promise<void> {
  await Preferences.set({ key: AUTO_CONNECT_KEY, value: 'false' });
}
