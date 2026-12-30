'use client';

import { useEffect, useState } from 'react';
import { collectWaterSupplyCandidates, type WaterSupplyCandidate } from '../common/waterSupply';
import { queryClusters } from '../components/firebase/clusterQuery';

/** Hydrants, suction points and ponds around a position, the nearest first. */
export default function useNearbyWaterSupply(
  lat: number | undefined,
  lng: number | undefined,
  radius: number,
  limit: number,
): { candidates: WaterSupplyCandidate[]; status: 'loading' | 'ready' | 'failed' } {
  const key = `${lat},${lng},${radius},${limit}`;
  const [result, setResult] = useState<{
    key: string;
    candidates: WaterSupplyCandidate[];
    failed?: boolean;
  }>();

  useEffect(() => {
    if (lat === undefined || lng === undefined) return;
    let active = true;
    const center = { lat, lng };
    queryClusters(center, radius)
      .then((clusters) => {
        const candidates = collectWaterSupplyCandidates(clusters, center, { radius, limit });
        if (active) setResult({ key, candidates });
      })
      .catch((err) => {
        console.error('unable to load the water supply', err);
        if (active) setResult({ key, candidates: [], failed: true });
      });
    return () => {
      active = false;
    };
  }, [key, lat, lng, radius, limit]);

  // The result of another position is none at all.
  if (result?.key !== key) return { candidates: [], status: 'loading' };
  return { candidates: result.candidates, status: result.failed ? 'failed' : 'ready' };
}
