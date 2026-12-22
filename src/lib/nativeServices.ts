import { Capacitor } from '@capacitor/core';

/**
 * Whether the native background services (Radiacode, GPS track, live
 * location) exist. Both apps ship the same plugin `RadiacodeNotification`:
 * `RadiacodeNotificationPlugin.java` on Android and
 * `RadiacodeNotificationPlugin.swift` on iOS.
 */
export function hasNativeServices(): boolean {
  return (
    typeof window !== 'undefined' &&
    Capacitor.isNativePlatform() &&
    ['android', 'ios'].includes(Capacitor.getPlatform())
  );
}
