import { Capacitor } from '@capacitor/core';
import {
  GasDetectorDeviceRef,
  GasDetectorFailure,
  GasDetectorStatus,
  GasReading,
} from './types';

export type GasDetectorSupport = 'supported' | 'unsupported' | 'appOutdated';

export interface GasDetectorListener {
  onReading: (reading: GasReading) => void;
  /** `failure` when the adapter gave up on its own. */
  onStatus: (status: GasDetectorStatus, failure?: GasDetectorFailure) => void;
}

/**
 * A connection to one gas detector. The adapter owns reconnecting: after
 * `connect` it keeps trying until `disconnect`.
 */
export interface GasDetectorAdapter {
  support(): GasDetectorSupport;
  /** Device picker; `null` when the user cancels. */
  requestDevice(): Promise<GasDetectorDeviceRef | null>;
  /** Rejects only when the first attempt fails for good (web). */
  connect(device: GasDetectorDeviceRef): Promise<void>;
  disconnect(): Promise<void>;
  subscribe(listener: GasDetectorListener): () => void;
  /** Connection that outlived the page (Android service), if any. */
  getActiveDevice(): Promise<GasDetectorDeviceRef | null>;
  /** Whether a remembered device can be reached without a user gesture. */
  canAutoConnect: boolean;
}

/** `demo` only applies in the browser: the app records natively. */
export async function getGasDetectorAdapter(
  demo = false,
): Promise<GasDetectorAdapter> {
  if (Capacitor.isNativePlatform()) {
    return (await import('./adapter.native')).nativeGasDetectorAdapter;
  }
  if (demo) return (await import('./adapter.demo')).createDemoGasDetectorAdapter();
  return (await import('./adapter.web')).createWebGasDetectorAdapter();
}
