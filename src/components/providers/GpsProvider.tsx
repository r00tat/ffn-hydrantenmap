'use client';

import L from 'leaflet';
import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useGpsLineRecorder } from '../../hooks/recording/useGpsLineRecorder';
import { useRadiacodePointRecorder } from '../../hooks/recording/useRadiacodePointRecorder';
import {
  isNativeTrackingAvailable,
  nativeStartTrack,
  nativeStopTrack,
  NativeTrackOpts,
} from '../../hooks/radiacode/nativeTrackBridge';
import {
  isNativeGpsTrackingAvailable,
  nativeStartGpsTrack,
  nativeStopGpsTrack,
  NativeGpsTrackOpts,
} from '../../hooks/recording/nativeGpsTrackBridge';
import { RadiacodeNotification } from '../../hooks/radiacode/radiacodeNotification';
import { useNotificationStopListener } from '../../hooks/radiacode/useNotificationStopListener';
import {
  GasDetector,
  isGasDetectorPluginAvailable,
  removeWhenReady,
} from '../../hooks/gasdetector/plugin';
import {
  StationWeather,
  WEATHER_MAX_AGE_MS,
  weatherFieldData,
} from '../../common/stationWeather';
import useStationWeather from '../../hooks/useStationWeather';
import {
  isPauseSupported,
  isRecordingPluginAvailable,
  NativeRecordingState,
  Recording,
} from '../../hooks/recording/recordingControl';
import { useGasPointRecorder } from '../../hooks/recording/useGasPointRecorder';
import {
  SampleRateSpec,
  serializeSampleRateToBridge,
} from '../../hooks/radiacode/types';
import { RadiacodeDeviceRef } from '../../hooks/radiacode/types';
import { useRadiacode } from './RadiacodeProvider';
import { useGasDetector } from './GasDetectorProvider';
import { usePositionContext } from './PositionProvider';
import { useFirecallId } from '../../hooks/useFirecall';
import useFirebaseLogin from '../../hooks/useFirebaseLogin';
import useFirecallItemAdd from '../../hooks/useFirecallItemAdd';

export type GpsRecordingMode = 'gps' | 'radiacode' | 'gas';

export interface RecordingTrack {
  /** `null` for a GPS track and until the native service has told it. */
  layerId: string | null;
  /** A recording stays in the firecall it was started in, like in the native
   * services: the layer does not exist in another one. */
  firecallId: string | null;
  sampleRate: SampleRateSpec;
}

/** The Radiacode and the gas detector can record at the same time. */
export type RecordingTracks = Partial<Record<GpsRecordingMode, RecordingTrack>>;

const ALL_MODES: GpsRecordingMode[] = ['gps', 'radiacode', 'gas'];
const NO_TRACK: RecordingTrack = {
  layerId: null,
  firecallId: null,
  sampleRate: 'normal',
};

export interface GpsProviderContextValue {
  isRecording: boolean;
  /** Pausing applies to all tracks. */
  isPaused: boolean;
  /** False in app versions whose services cannot pause what is recorded. */
  canPause: boolean;
  tracks: RecordingTracks;
  /** Weather near the current position while a detector is in use. */
  weather: StationWeather | null;

  // Actions
  startGpsRecording: (layerId: string, sampleRate: SampleRateSpec) => Promise<void>;
  startRadiacodeRecording: (device: RadiacodeDeviceRef, layerId: string, sampleRate: SampleRateSpec) => Promise<void>;
  startGasRecording: (layerId: string, sampleRate: SampleRateSpec) => Promise<void>;
  stopRecording: () => Promise<void>;
  pauseRecording: () => Promise<void>;
  resumeRecording: () => Promise<void>;
}

function without(tracks: RecordingTracks, modes: GpsRecordingMode[]): RecordingTracks {
  const next = { ...tracks };
  for (const mode of modes) delete next[mode];
  return next;
}

/** What the page shows after a message of the native services. */
function tracksFromNative(
  previous: RecordingTracks,
  state: NativeRecordingState,
): RecordingTracks {
  const next: RecordingTracks = {};
  // An app version without the list only reports the Radiacode or GPS service
  // while that one records, so it says nothing about the gas detector.
  const isPartial = !state.recordings && state.mode && state.mode !== 'gas';
  if (isPartial && previous.gas) next.gas = previous.gas;
  for (const { mode, layerId, firecallId } of state.recordings ?? [state]) {
    if (!mode) continue;
    next[mode] = {
      layerId: layerId ?? null,
      firecallId: firecallId ?? null,
      sampleRate: previous[mode]?.sampleRate ?? 'normal',
    };
  }
  return next;
}

export default GpsProvider;

export const GpsProviderContext = createContext<GpsProviderContextValue | null>(null);

export function useGpsProvider(): GpsProviderContextValue {
  const ctx = useContext(GpsProviderContext);
  if (!ctx) {
    throw new Error('useGpsProvider must be used within a GpsProvider');
  }
  return ctx;
}

interface GpsProviderProps {
  children: ReactNode;
}

export function GpsProvider({ children }: GpsProviderProps) {
  const [tracks, setTracks] = useState<RecordingTracks>({});
  const [isPaused, setIsPaused] = useState(false);
  /** Whether the app knows and pauses all recordings at once. */
  const [nativeKnowsAll, setNativeKnowsAll] = useState(false);

  const [position, isPositionSet] = usePositionContext();
  const { measurement, device: radiacodeDevice } = useRadiacode();
  const { reading: gasReading, device: gasDevice } = useGasDetector();
  const firecallId = useFirecallId();
  const { email: creatorEmail } = useFirebaseLogin();
  const addRadiacodeItem = useFirecallItemAdd(tracks.radiacode?.firecallId ?? null);
  const addGasItem = useFirecallItemAdd(tracks.gas?.firecallId ?? null);
  const firestoreDb = process.env.NEXT_PUBLIC_FIRESTORE_DB || '';

  // Sync with native state on mount
  useEffect(() => {
    if (isNativeTrackingAvailable() || isNativeGpsTrackingAvailable()) {
      if (typeof RadiacodeNotification.getState === 'function') {
        RadiacodeNotification.getState().then((state) => {
          setTracks((current) => ({
            ...(state.radiacodeTracking ? { radiacode: NO_TRACK } : {}),
            ...(state.gpsTracking ? { gps: NO_TRACK } : {}),
            ...current,
          }));
        }).catch(err => {
          console.warn('[GpsProvider] Failed to get native state', err);
        });
      }
    }
  }, []);

  const weather = useStationWeather(
    !!tracks.gas || !!tracks.radiacode || !!gasReading || !!measurement,
    isPositionSet ? position : null,
  );
  useEffect(() => {
    // The Android services write their points without this page.
    if (!weather || !isGasDetectorPluginAvailable()) return;
    GasDetector.setWeather({
      fields: weatherFieldData(weather, weather.time),
      expiresAt: weather.time + WEATHER_MAX_AGE_MS,
    }).catch((err) => console.warn('[GpsProvider] setWeather failed', err));
  }, [weather]);

  const gpsRecorder = useGpsLineRecorder({
    active: !!tracks.gps,
    paused: isPaused,
    layerId: tracks.gps?.layerId ?? null,
    sampleRate: tracks.gps?.sampleRate ?? 'normal',
  });

  useRadiacodePointRecorder({
    active: !!tracks.radiacode && !isPaused,
    layerId: tracks.radiacode?.layerId ?? '',
    sampleRate: tracks.radiacode?.sampleRate ?? 'normal',
    device: radiacodeDevice,
    measurement,
    weather,
    position: isPositionSet ? { lat: position.lat, lng: position.lng } : null,
    addItem: addRadiacodeItem,
    firecallId: firecallId ?? '',
    creatorEmail: creatorEmail ?? '',
    firestoreDb,
  });

  // The Android service keeps recording without the page: pick it up on mount
  // and follow when it stops (notification button, device disconnected).
  useEffect(() => {
    if (!isGasDetectorPluginAvailable()) return;
    GasDetector.getState()
      .then(({ trackLayerId }) => {
        if (!trackLayerId) return;
        setTracks((current) => ({
          ...current,
          gas: { ...(current.gas ?? NO_TRACK), layerId: trackLayerId },
        }));
      })
      .catch((err) => console.warn('[GpsProvider] gas state failed', err));
    return removeWhenReady(
      GasDetector.addListener('trackStopped', () => {
        setTracks((current) => without(current, ['gas']));
      }),
    );
  }, []);

  // The watch and the notification change the recording without this page.
  useEffect(() => {
    if (!isRecordingPluginAvailable()) return;
    const apply = (state: NativeRecordingState) => {
      const running = state.recordings ?? (state.mode ? [state] : []);
      setNativeKnowsAll(!!state.recordings);
      setTracks((current) => tracksFromNative(current, state));
      setIsPaused(running.length > 0 && running.every((r) => r.paused));
    };
    Recording.getState()
      .then((state) => {
        setNativeKnowsAll(!!state.recordings);
        if (state.mode) apply(state);
      })
      .catch((err) => console.warn('[GpsProvider] recording state failed', err));
    return removeWhenReady(Recording.addListener('recordingChanged', apply));
  }, []);

  const gasDeviceLabel = [gasDevice?.name ?? 'Dräger', gasReading?.serial]
    .filter(Boolean)
    .join(' ');

  useGasPointRecorder({
    active: !!tracks.gas && !isPaused,
    layerId: tracks.gas?.layerId ?? '',
    sampleRate: tracks.gas?.sampleRate ?? 'normal',
    deviceLabel: gasDeviceLabel,
    reading: gasReading,
    weather,
    position: isPositionSet ? position : null,
    addItem: addGasItem,
  });

  const modes = ALL_MODES.filter((mode) => tracks[mode]);
  const isRecording = modes.length > 0;
  const canPause =
    isPauseSupported() &&
    (modes.length < 2 || !isRecordingPluginAvailable() || nativeKnowsAll);

const startRadiacodeRecording = useCallback(async (d: RadiacodeDeviceRef, lId: string, rate: SampleRateSpec) => {
  setTracks((current) => ({
    ...current,
    radiacode: { layerId: lId, firecallId: firecallId ?? null, sampleRate: rate },
  }));
  setIsPaused(false);

  if (isNativeTrackingAvailable()) {
    await nativeStartTrack({
      firecallId: firecallId ?? '',
      layerId: lId,
      sampleRate: rate,
      deviceLabel: `${d.name} (${d.serial})`,
      creator: creatorEmail ?? '',
      firestoreDb,
    }).catch(err => console.error('[GpsProvider] nativeStartTrack failed', err));
  }
}, [firecallId, creatorEmail, firestoreDb]);

const startGpsRecording = useCallback(async (lId: string, rate: SampleRateSpec) => {
  setTracks((current) => ({
    ...current,
    gps: { layerId: lId, firecallId: null, sampleRate: rate },
  }));
  setIsPaused(false);

  if (isPositionSet) {
    // For GPS mode, the gpsRecorder (web) handles the native bridge itself
    // OR we handle it here. Looking at useGpsLineRecorder, it handles it.
    // But we should be consistent.
    await gpsRecorder.startRecording(L.latLng(position), rate);
  }
}, [gpsRecorder, isPositionSet, position]);

  const startGasRecording = useCallback(
    async (lId: string, rate: SampleRateSpec) => {
      if (isGasDetectorPluginAvailable()) {
        await GasDetector.startTrack({
          firecallId: firecallId ?? '',
          layerId: lId,
          deviceLabel: gasDeviceLabel,
          creator: creatorEmail ?? '',
          firestoreDb,
          ...serializeSampleRateToBridge(rate),
        });
      }
      setTracks((current) => ({
        ...current,
        gas: { layerId: lId, firecallId: firecallId ?? null, sampleRate: rate },
      }));
      setIsPaused(false);
    },
    [firecallId, gasDeviceLabel, creatorEmail, firestoreDb],
  );

  const stopTracks = useCallback(async (stopped: GpsRecordingMode[]) => {
    if (stopped.includes('gas') && tracks.gas && isGasDetectorPluginAvailable()) {
      await GasDetector.stopTrack().catch((err) =>
        console.error('[GpsProvider] gas stopTrack failed', err),
      );
    }
    if (stopped.includes('gps') && tracks.gps && isPositionSet) {
      await gpsRecorder.stopRecording(L.latLng(position));
    }

    setTracks((current) => without(current, stopped));
    if (Object.keys(without(tracks, stopped)).length === 0) setIsPaused(false);

    if (stopped.includes('radiacode') && isNativeTrackingAvailable()) {
      await nativeStopTrack().catch(() => null);
    }
    if (stopped.includes('gps') && isNativeGpsTrackingAvailable()) {
      await nativeStopGpsTrack().catch(() => null);
    }
  }, [gpsRecorder, isPositionSet, position, tracks]);

  const stopRecording = useCallback(() => stopTracks(ALL_MODES), [stopTracks]);

  const pauseRecording = useCallback(async () => {
    if (isRecordingPluginAvailable()) await Recording.pause();
    setIsPaused(true);
  }, []);

  const resumeRecording = useCallback(async () => {
    if (isRecordingPluginAvailable()) await Recording.resume();
    setIsPaused(false);
  }, []);

  // „Tracking beenden" der FGS-Notification: stoppt eine laufende
  // GPS-/Radiacode-Aufzeichnung über den regulären Stop-Pfad. Die Gasmessung
  // hat ihre eigene Notification und läuft weiter.
  useNotificationStopListener(() => {
    if (tracks.radiacode || tracks.gps) {
      stopTracks(['radiacode', 'gps']).catch((err) =>
        console.warn('[GpsProvider] stopping after stopRequested failed', err),
      );
    }
  });

  const value = useMemo(() => ({
    isRecording,
    isPaused,
    canPause,
    tracks,
    weather,
    startGpsRecording,
    startRadiacodeRecording,
    startGasRecording,
    stopRecording,
    pauseRecording,
    resumeRecording,
  }), [
    isRecording,
    isPaused,
    canPause,
    tracks,
    weather,
    startGpsRecording,
    startRadiacodeRecording,
    startGasRecording,
    stopRecording,
    pauseRecording,
    resumeRecording,
  ]);

  return (
    <GpsProviderContext.Provider value={value}>
      {children}
    </GpsProviderContext.Provider>
  );
}

