'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useLayerDataSource } from '../components/Map/layers/LayerDataSource';
import type { PegelstandData } from '../components/Map/layers/PegelstandAction';
import useFirebaseCollection from './useFirebaseCollection';

const REFRESH_MS = 5 * 60 * 1000;

/** Position of a station in Burgenland, maintained by admins. */
export interface PegelstandStation {
  id: string;
  name: string;
  type: 'river' | 'lake';
  hzbnr?: string;
  lat: number;
  lng: number;
  detailUrl: string;
}

export interface WaterLevelStation extends PegelstandData {
  lat: number;
  lng: number;
}

/** Adds the positions; an entry without one cannot be placed and is left out. */
export function placeWaterLevels(
  entries: PegelstandData[],
  stations: PegelstandStation[],
): WaterLevelStation[] {
  const byId = new Map(stations.map((station) => [station.id, station]));
  return entries.flatMap((entry) => {
    // Lower Austria and Styria deliver coordinates, Burgenland does not.
    const own = (entry.source === 'noe' || entry.source === 'stmk') && entry.lat && entry.lng;
    const position = own ? entry : byId.get(entry.slug);
    if (!position || (!position.lat && !position.lng)) return [];
    return [{ ...entry, lat: position.lat!, lng: position.lng! }];
  });
}

export function waterLevelDetailUrl({ source, detailUrl }: PegelstandData): string {
  return source === 'noe' || source === 'stmk'
    ? detailUrl
    : `https://wasser.bgld.gv.at${detailUrl}`;
}

/**
 * Current water levels with position, for the map layer and the dashboard.
 * After an error the last values stay, each carries its own timestamp.
 */
export default function useWaterLevels(enabled = true): {
  stations: WaterLevelStation[];
  status: 'loading' | 'ready' | 'failed';
} {
  const { pegelstaende } = useLayerDataSource();
  const [entries, setEntries] = useState<PegelstandData[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const loadedAt = useRef(0);
  const positions = useFirebaseCollection<PegelstandStation>({
    collectionName: 'pegelstand_stations',
  });

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const refresh = async () => {
      try {
        const result = await pegelstaende();
        if (!active) return;
        loadedAt.current = Date.now();
        setEntries(result);
        setStatus('ready');
      } catch (err) {
        console.error('Failed to fetch water levels', err);
        if (active) setStatus('failed');
      }
    };
    // Switching the layer off and on again needs no new request.
    if (Date.now() - loadedAt.current >= REFRESH_MS) void refresh();
    const interval = setInterval(() => void refresh(), REFRESH_MS);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [enabled, pegelstaende]);

  const stations = useMemo(() => placeWaterLevels(entries, positions), [entries, positions]);
  return { stations, status };
}
