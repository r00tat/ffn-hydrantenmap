import { Capacitor } from '@capacitor/core';
import { isDevEnvironment } from './appEnvironment';

/**
 * Simulated devices and positions exist only in dev and locally: invented
 * data must never reach a real firecall. Not in the Android app either, where
 * native services record with the real sensors.
 */
export function isSimulationAvailable(): boolean {
  return isDevEnvironment() && !Capacitor.isNativePlatform();
}
