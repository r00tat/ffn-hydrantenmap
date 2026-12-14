// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { availableLayers, overlayLayers } from '../components/Map/tiles';
import {
  DEFAULT_MONITOR_CONFIG,
  MONITOR_BASE_LAYER_KEYS,
  MONITOR_WMS_LAYER_KEYS,
} from './monitorLink';

describe('Kartenschlüssel des Monitors', () => {
  it('nennt nur Hintergrundkarten aus tiles.ts', () => {
    for (const key of MONITOR_BASE_LAYER_KEYS) {
      expect(availableLayers, key).toHaveProperty(key);
    }
    expect(MONITOR_BASE_LAYER_KEYS).toContain(
      DEFAULT_MONITOR_CONFIG.map.baseLayer,
    );
  });

  it('nennt nur Overlays aus tiles.ts', () => {
    for (const key of MONITOR_WMS_LAYER_KEYS) {
      expect(overlayLayers, key).toHaveProperty(key);
    }
  });

  it('bietet den Luftraum von Austro Control an', () => {
    expect(MONITOR_WMS_LAYER_KEYS).toContain('luftraum_austrocontrol');
  });
});
