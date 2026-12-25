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

export interface GpsProviderContextValue {
  isRecording: boolean;
  isPaused: boolean;
  /** False in app versions whose services cannot pause. */
  canPause: boolean;
  mode: GpsRecordingMode | null;
  isRadiacodeTracking: boolean; // Native status
  isGpsTracking: boolean; // Native status
  
  // Configuration
  layerId: string | null;
  sampleRate: SampleRateSpec;
  /** Weather near the current position while a detector is in use. */
  weather: StationWeather | null;
  device: RadiacodeDeviceRef | null;

  // Actions
  startGpsRecording: (layerId: string, sampleRate: SampleRateSpec) => Promise<void>;
  startRadiacodeRecording: (device: RadiacodeDeviceRef, layerId: string, sampleRate: SampleRateSpec) => Promise<void>;
  startGasRecording: (layerId: string, sampleRate: SampleRateSpec) => Promise<void>;
  stopRecording: () => Promise<void>;
  pauseRecording: () => Promise<void>;
  resumeRecording: () => Promise<void>;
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
  const [isRadiacodeTracking, setIsRadiacodeTracking] = useState(false);
  const [isGpsTracking, setIsGpsTracking] = useState(false);
  
  const [mode, setMode] = useState<GpsRecordingMode | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [layerId, setLayerId] = useState<string | null>(null);
  const [sampleRate, setSampleRate] = useState<SampleRateSpec>('normal');
  const [device, setDevice] = useState<RadiacodeDeviceRef | null>(null);

  const [position, isPositionSet] = usePositionContext();
  const { measurement, device: radiacodeDevice } = useRadiacode();
  const { reading: gasReading, device: gasDevice } = useGasDetector();
  const firecallId = useFirecallId();
  const { email: creatorEmail } = useFirebaseLogin();
  // A recording stays in the firecall it was started in, like in the Android
  // services: the layer does not exist in another one.
  const [recordingFirecallId, setRecordingFirecallId] = useState<string | null>(
    null,
  );
  const addFirecallItem = useFirecallItemAdd(recordingFirecallId);
  const firestoreDb = process.env.NEXT_PUBLIC_FIRESTORE_DB || '';

  // Sync with native state on mount
  useEffect(() => {
    if (isNativeTrackingAvailable() || isNativeGpsTrackingAvailable()) {
      if (typeof RadiacodeNotification.getState === 'function') {
        RadiacodeNotification.getState().then((state) => {
          setIsRadiacodeTracking(state.radiacodeTracking);
          setIsGpsTracking(state.gpsTracking);
          
          if (state.radiacodeTracking) {
            setMode('radiacode');
          } else if (state.gpsTracking) {
            setMode('gps');
          }
        }).catch(err => {
          console.warn('[GpsProvider] Failed to get native state', err);
        });
      }
    }
  }, []);

  const weather = useStationWeather(
    mode === 'gas' || mode === 'radiacode' || !!gasReading || !!measurement,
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
    active: mode === 'gps',
    paused: isPaused,
    layerId: layerId,
    sampleRate: sampleRate,
  });

  useRadiacodePointRecorder({
    active: mode === 'radiacode' && !isPaused,
    layerId: layerId ?? '',
    sampleRate: sampleRate,
    device: radiacodeDevice,
    measurement,
    weather,
    position: isPositionSet ? { lat: position.lat, lng: position.lng } : null,
    addItem: addFirecallItem,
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
        setMode('gas');
        setLayerId(trackLayerId);
      })
      .catch((err) => console.warn('[GpsProvider] gas state failed', err));
    return removeWhenReady(
      GasDetector.addListener('trackStopped', () => {
        setMode((current) => (current === 'gas' ? null : current));
      }),
    );
  }, []);

  // The watch and the notification change the recording without this page.
  useEffect(() => {
    if (!isRecordingPluginAvailable()) return;
    const apply = (state: NativeRecordingState) => {
      const next = state.mode ?? null;
      setMode(next);
      setIsPaused(state.paused);
      setIsRadiacodeTracking(next === 'radiacode');
      setIsGpsTracking(next === 'gps');
      setLayerId(state.layerId ?? null);
      setRecordingFirecallId(state.firecallId ?? null);
    };
    Recording.getState()
      .then((state) => {
        if (state.mode) apply(state);
      })
      .catch((err) => console.warn('[GpsProvider] recording state failed', err));
    return removeWhenReady(Recording.addListener('recordingChanged', apply));
  }, []);

  const gasDeviceLabel = [gasDevice?.name ?? 'Dräger', gasReading?.serial]
    .filter(Boolean)
    .join(' ');

  useGasPointRecorder({
    active: mode === 'gas' && !isPaused,
    layerId: layerId ?? '',
    sampleRate,
    deviceLabel: gasDeviceLabel,
    reading: gasReading,
    weather,
    position: isPositionSet ? position : null,
    addItem: addFirecallItem,
  });

  const isRecording = mode !== null || isRadiacodeTracking || isGpsTracking;
const startRadiacodeRecording = useCallback(async (d: RadiacodeDeviceRef, lId: string, rate: SampleRateSpec) => {
  setMode('radiacode');
  setIsPaused(false);
  setRecordingFirecallId(firecallId ?? null);
  setLayerId(lId);
  setSampleRate(rate);
  setDevice(d);
  setIsRadiacodeTracking(true);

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
  setMode('gps');
  setIsPaused(false);
  setLayerId(lId);
  setSampleRate(rate);
  setIsGpsTracking(true);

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
      setMode('gas');
      setIsPaused(false);
      setRecordingFirecallId(firecallId ?? null);
      setLayerId(lId);
      setSampleRate(rate);
    },
    [firecallId, gasDeviceLabel, creatorEmail, firestoreDb],
  );

  const stopRecording = useCallback(async () => {
    if (mode === 'gas' && isGasDetectorPluginAvailable()) {
      await GasDetector.stopTrack().catch((err) =>
        console.error('[GpsProvider] gas stopTrack failed', err),
      );
    }
    if (mode === 'gps' && isPositionSet) {
      await gpsRecorder.stopRecording(L.latLng(position));
    }
    
    setMode(null);
    setIsPaused(false);
    setRecordingFirecallId(null);
    setLayerId(null);
    setDevice(null);
    setIsRadiacodeTracking(false);
    setIsGpsTracking(false);
    
    if (isNativeTrackingAvailable()) {
      await nativeStopTrack().catch(() => null);
    }
    if (isNativeGpsTrackingAvailable()) {
      await nativeStopGpsTrack().catch(() => null);
    }
  }, [gpsRecorder, isPositionSet, mode, position]);

  const pauseRecording = useCallback(async () => {
    if (isRecordingPluginAvailable()) await Recording.pause();
    setIsPaused(true);
  }, []);

  const resumeRecording = useCallback(async () => {
    if (isRecordingPluginAvailable()) await Recording.resume();
    setIsPaused(false);
  }, []);

  // „Tracking beenden" der FGS-Notification: stoppt eine laufende
  // GPS-/Radiacode-Aufzeichnung über den regulären stopRecording()-Pfad.
  useNotificationStopListener(() => {
    if (mode !== null || isRadiacodeTracking || isGpsTracking) {
      stopRecording().catch((err) =>
        console.warn('[GpsProvider] stopRecording after stopRequested failed', err),
      );
    }
  });

  const value = useMemo(() => ({
    isRecording,
    isPaused,
    canPause: isPauseSupported(),
    mode,
    isRadiacodeTracking,
    isGpsTracking,
    layerId,
    sampleRate,
    weather,
    device,
    startGpsRecording,
    startRadiacodeRecording,
    startGasRecording,
    stopRecording,
    pauseRecording,
    resumeRecording,
  }), [
    isRecording,
    isPaused,
    mode,
    isRadiacodeTracking,
    isGpsTracking,
    layerId,
    sampleRate,
    weather,
    device,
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

