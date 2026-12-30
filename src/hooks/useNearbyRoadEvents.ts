'use client';

import { useEffect, useState } from 'react';
import { boundsAround, nearbyRoadEvents } from '../common/nearby';
import type { RoadEventWithPath } from '../common/roadEvents';
import { useLayerDataSource } from '../components/Map/layers/LayerDataSource';

const REFRESH_MS = 5 * 60 * 1000;

export type NearbyRoadEvent = RoadEventWithPath & { distance: number };

interface NearbyRoadEvents {
  events: NearbyRoadEvent[];
  status: 'loading' | 'ready' | 'partial' | 'notConfigured' | 'failed';
}

const LOADING: NearbyRoadEvents = { events: [], status: 'loading' };

/** Traffic reports around a position; after an error the last ones stay. */
export default function useNearbyRoadEvents(
  lat: number | undefined,
  lng: number | undefined,
  radius: number,
  online: boolean,
): NearbyRoadEvents {
  const { roadEvents } = useLayerDataSource();
  const key = `${lat},${lng},${radius}`;
  const [result, setResult] = useState<NearbyRoadEvents & { key: string }>();

  useEffect(() => {
    if (lat === undefined || lng === undefined || !online) return;
    let active = true;
    const center = { lat, lng };
    const load = async () => {
      try {
        const { configured, events, failedFeeds } = await roadEvents(boundsAround(center, radius));
        if (!active) return;
        setResult({
          key,
          events: nearbyRoadEvents(events, center, radius),
          status: !configured ? 'notConfigured' : failedFeeds.length > 0 ? 'partial' : 'ready',
        });
      } catch (err) {
        console.error('unable to load the traffic reports', err);
        if (!active) return;
        setResult((prev) => ({
          key,
          events: prev?.key === key ? prev.events : [],
          status: 'failed',
        }));
      }
    };
    void load();
    const interval = setInterval(() => void load(), REFRESH_MS);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [key, lat, lng, online, radius, roadEvents]);

  return result?.key === key ? result : LOADING;
}
