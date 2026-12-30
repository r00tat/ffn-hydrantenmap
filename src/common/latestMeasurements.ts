import type { FirecallItem, FirecallLayer } from '../components/firebase/firestore';
import { parseTimestamp } from './time-format';

export interface RecordedMeasurement {
  id: string;
  /** Name of the point, which holds the readings. */
  name: string;
  /** Time in ms. */
  at: number;
  device?: string;
  layerName: string;
  fieldData: Record<string, string | number | boolean>;
}

/**
 * The last recorded point of every measuring device and layer, newest first.
 * Everybody in the firecall sees them, unlike the live values, which only the
 * device connected via Bluetooth has.
 */
export function latestMeasurements(
  items: readonly FirecallItem[],
  layers: Record<string, FirecallLayer>,
  layerType: 'gas' | 'radiacode',
): RecordedMeasurement[] {
  const latest = new Map<string, RecordedMeasurement>();
  for (const item of items) {
    const layer = item.layer ? layers[item.layer] : undefined;
    if (!item.id || item.type !== 'marker' || layer?.layerType !== layerType) continue;
    // A marker placed by hand in the layer is no measurement.
    if (!item.fieldData || Object.keys(item.fieldData).length === 0) continue;
    const at = parseTimestamp(item.datum)?.valueOf();
    if (at === undefined || Number.isNaN(at)) continue;
    const device = item.fieldData.device ? String(item.fieldData.device) : undefined;
    const key = JSON.stringify([item.layer, device]);
    if (at <= (latest.get(key)?.at ?? -Infinity)) continue;
    latest.set(key, {
      id: item.id,
      name: item.name,
      at,
      device,
      layerName: layer.name,
      fieldData: item.fieldData,
    });
  }
  return [...latest.values()].sort((a, b) => b.at - a.at);
}
