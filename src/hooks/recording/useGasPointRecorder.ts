'use client';

import haversine from 'haversine-distance';
import { useEffect, useRef } from 'react';
import { StationWeather, weatherFieldData } from '../../common/stationWeather';
import { FirecallItem } from '../../components/firebase/firestore';
import { isGasDetectorPluginAvailable } from '../gasdetector/plugin';
import {
  gasMarker,
  statusText,
  withoutStaleValues,
} from '../gasdetector/reading';
import { GasReading } from '../gasdetector/types';
import { decideShouldRecordPoint } from '../radiacode/sampleGate';
import { SampleRateSpec } from '../radiacode/types';

const MIN_INTERVAL_MS = 1_000;

export interface UseGasPointRecorderParams {
  active: boolean;
  layerId: string;
  sampleRate: SampleRateSpec;
  deviceLabel: string;
  reading: GasReading | null;
  weather?: StationWeather | null;
  position: { lat: number; lng: number } | null;
  addItem: (item: FirecallItem) => Promise<{ id: string }>;
}

interface LastPoint {
  lat: number;
  lng: number;
  time: number;
  status: string;
}

/**
 * Writes measuring points in the browser. In the Android app the foreground
 * service does this (GasTrackRecorder.kt), so it continues in the background.
 */
export function useGasPointRecorder({
  active,
  layerId,
  sampleRate,
  deviceLabel,
  reading,
  weather,
  position,
  addItem,
}: UseGasPointRecorderParams): void {
  const lastRef = useRef<LastPoint | null>(null);

  useEffect(() => {
    if (!active) {
      lastRef.current = null;
      return;
    }
    if (isGasDetectorPluginAvailable() || !layerId || !reading || !position) {
      return;
    }
    const now = Date.now();
    const current = withoutStaleValues(reading, now);
    const status = statusText(current);
    const last = lastRef.current;
    if (last) {
      const elapsed = now - last.time;
      // An alarm that starts or ends must not wait for the next interval.
      const statusChanged =
        status !== last.status && elapsed >= MIN_INTERVAL_MS;
      const due = decideShouldRecordPoint({
        distanceMeters: haversine(last, position),
        dtSec: elapsed / 1000,
        rate: sampleRate,
      });
      if (!statusChanged && !due) return;
    }
    lastRef.current = {
      lat: position.lat,
      lng: position.lng,
      time: now,
      status,
    };
    const marker = gasMarker(current, position, layerId, deviceLabel);
    addItem({
      ...marker,
      fieldData: { ...marker.fieldData, ...weatherFieldData(weather, now) },
    }).catch((err) =>
      console.error('[GasDetector] writing the measuring point failed', err),
    );
  }, [active, layerId, sampleRate, deviceLabel, reading, weather, position, addItem]);
}
