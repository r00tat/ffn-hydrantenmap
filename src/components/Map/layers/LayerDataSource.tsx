'use client';

import { createContext, useContext } from 'react';
import type { BoundingBox, RoadEventsResult } from '../../../common/roadEvents';
import {
  fetchPegelstandData,
  fetchPegelstandDataForMonitor,
  type PegelstandData,
} from './PegelstandAction';
import {
  fetchPowerOutageData,
  fetchPowerOutageDataForMonitor,
  type PowerOutage,
} from './PowerOutageAction';
import { fetchRoadEvents, fetchRoadEventsForMonitor } from './RoadEventsAction';

/**
 * Woher die Ebenen mit Server-Daten (Stromausfälle, Pegelstände,
 * Verkehrsmeldungen) ihre Daten holen. In der App über die Actions mit
 * Sitzung; der Monitor hat im iframe keine Sitzung und weist sich mit dem
 * Token seines Links aus (docs/monitor-einbindung.md).
 */
export interface LayerDataSource {
  powerOutages: () => Promise<PowerOutage[]>;
  pegelstaende: () => Promise<PegelstandData[]>;
  roadEvents: (bounds: BoundingBox) => Promise<RoadEventsResult>;
}

const sessionDataSource: LayerDataSource = {
  powerOutages: fetchPowerOutageData,
  pegelstaende: fetchPegelstandData,
  roadEvents: fetchRoadEvents,
};

export function monitorLayerDataSource(token: string): LayerDataSource {
  return {
    powerOutages: () => fetchPowerOutageDataForMonitor(token),
    pegelstaende: () => fetchPegelstandDataForMonitor(token),
    roadEvents: (bounds) => fetchRoadEventsForMonitor(token, bounds),
  };
}

const LayerDataSourceContext = createContext<LayerDataSource>(sessionDataSource);

export const LayerDataSourceProvider = LayerDataSourceContext.Provider;

export function useLayerDataSource(): LayerDataSource {
  return useContext(LayerDataSourceContext);
}
