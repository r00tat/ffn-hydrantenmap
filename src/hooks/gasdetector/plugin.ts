import { Capacitor, PluginListenerHandle, registerPlugin } from '@capacitor/core';
import { BridgeSampleRatePayload } from '../radiacode/types';
import { GasChannelReading, GasDetectorFailure, GasReading } from './types';

/** Channel as sent over the bridge: an unavailable value is left out. */
export type NativeGasChannel = Omit<GasChannelReading, 'value'> & {
  value?: number;
};

export type NativeGasReading = Omit<GasReading, 'channels'> & {
  channels: NativeGasChannel[];
};

export type NativeGasConnectionState =
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected';

export interface NativeGasState {
  state: NativeGasConnectionState;
  deviceAddress?: string;
  deviceName?: string;
  /** Layer of the running recording, missing when nothing is recorded. */
  trackLayerId?: string;
  reading?: NativeGasReading;
}

export interface NativeGasTrackOptions extends BridgeSampleRatePayload {
  firecallId: string;
  layerId: string;
  deviceLabel: string;
  creator: string;
  firestoreDb: string;
}

export interface GasDetectorPlugin {
  connect(options: { deviceAddress: string; deviceName: string }): Promise<void>;
  disconnect(): Promise<void>;
  getState(): Promise<NativeGasState>;
  startTrack(options: NativeGasTrackOptions): Promise<void>;
  stopTrack(): Promise<void>;
  /** Data fields for the points of gas and Radiacode recordings. */
  setWeather(options: {
    fields: Record<string, string | number>;
    expiresAt: number;
  }): Promise<void>;
  addListener(
    event: 'reading',
    handler: (reading: NativeGasReading) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    event: 'connectionState',
    handler: (event: {
      state: NativeGasConnectionState;
      failure?: GasDetectorFailure;
    }) => void,
  ): Promise<PluginListenerHandle>;
  /** Recording ended natively: notification button or device disconnected. */
  addListener(
    event: 'trackStopped',
    handler: () => void,
  ): Promise<PluginListenerHandle>;
}

const PLUGIN_NAME = 'GasDetector';

export const GasDetector = registerPlugin<GasDetectorPlugin>(PLUGIN_NAME);

/** False in the browser and in app versions older than the plugin. */
export function isGasDetectorPluginAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable(PLUGIN_NAME);
}

/** Removes the listener even if it is registered only after the cleanup. */
export function removeWhenReady(
  registration: Promise<PluginListenerHandle>,
): () => void {
  registration.catch((err) =>
    console.warn('[GasDetector] addListener failed', err),
  );
  return () => {
    registration.then((handle) => handle.remove()).catch(() => undefined);
  };
}
