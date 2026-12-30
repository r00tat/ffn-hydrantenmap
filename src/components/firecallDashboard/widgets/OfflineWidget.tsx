'use client';

import OfflineMapPreparation from '../../Map/OfflineMapPreparation';
import { useDashboard } from '../dashboardContext';

/** Loads the map tiles around the scene ahead; without a scene around the device. */
export default function OfflineWidget() {
  const { lat, lng } = useDashboard().firecall;
  return (
    <OfflineMapPreparation
      center={typeof lat === 'number' && typeof lng === 'number' ? { lat, lng } : undefined}
    />
  );
}
