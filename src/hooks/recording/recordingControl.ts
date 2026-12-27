import {
  Capacitor,
  PluginListenerHandle,
  registerPlugin,
} from '@capacitor/core';
import type { GpsRecordingMode } from '../../components/providers/GpsProvider';

interface NativeRecording {
  mode?: GpsRecordingMode;
  paused: boolean;
  firecallId?: string;
  /** Missing for a GPS track, which is a line and has no layer. */
  layerId?: string;
}

/**
 * State of the recordings in the native services, whoever changed it: this
 * page, the notification or the watch (docs/wear-os.md).
 * The fields on top are those of the first recording; `mode` is missing while
 * nothing is recorded.
 */
export interface NativeRecordingState extends NativeRecording {
  /** All of them. Missing in Android app versions that only report one. */
  recordings?: NativeRecording[];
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
