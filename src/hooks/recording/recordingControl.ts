import {
  Capacitor,
  PluginListenerHandle,
  registerPlugin,
} from '@capacitor/core';
import type { GpsRecordingMode } from '../../components/providers/GpsProvider';

/**
 * State of the recording in the native services, whoever changed it: this
 * page, the notification or the watch (docs/wear-os.md).
 */
export interface NativeRecordingState {
  /** Missing while nothing is recorded. */
  mode?: GpsRecordingMode;
  paused: boolean;
  firecallId?: string;
  /** Missing for a GPS track, which is a line and has no layer. */
  layerId?: string;
}

interface RecordingPlugin {
  getState(): Promise<NativeRecordingState>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  addListener(
    event: 'recordingChanged',
    handler: (state: NativeRecordingState) => void,
  ): Promise<PluginListenerHandle>;
}

const PLUGIN_NAME = 'Recording';

export const Recording = registerPlugin<RecordingPlugin>(PLUGIN_NAME);

/** False in the browser, on iOS and in Android app versions older than the plugin. */
export function isRecordingPluginAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable(PLUGIN_NAME);
}

/** In an app without the plugin the native services would record on regardless. */
export function isPauseSupported(): boolean {
  return !Capacitor.isNativePlatform() || isRecordingPluginAvailable();
}
