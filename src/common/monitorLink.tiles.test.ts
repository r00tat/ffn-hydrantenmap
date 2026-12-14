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

describe('Gewässernetz aus eHYD', () => {
  const layer = overlayLayers.gewaessernetz_ehyd;

  it('steht auf der Karte und auf dem Monitor zur Wahl', () => {
    expect(layer).toBeDefined();
    expect(MONITOR_WMS_LAYER_KEYS).toContain('gewaessernetz_ehyd');
  });

  it('hält die Grenzen des eHYD-Kachel-Caches ein', () => {
    // Der Cache beantwortet nur 512er-Kacheln, nur EPSG:3857 und liefert
    // ab Leaflet-Zoom 17 leere Kacheln (siehe docs/kartenlayer.md).
    expect(layer.type).toBe('WMS');
    expect(layer.url).toBe('https://tiles.lfrz.gv.at/ehyd?');
    expect(layer.options.layers).toBe('gewaesser');
    expect(layer.options.tileSize).toBe(512);
    expect(layer.options.maxNativeZoom).toBe(16);
    expect(layer.options.transparent).toBe(true);
    expect(layer.enabled).not.toBe(true);
  });

  it('nennt eHYD als Quelle', () => {
    expect(String(layer.options.attribution)).toContain('https://ehyd.gv.at');
  });
});
