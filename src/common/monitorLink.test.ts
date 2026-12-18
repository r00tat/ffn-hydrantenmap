import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MONITOR_CONFIG,
  normalizeMonitorConfig,
  monitorPaletteMode,
  pickCurrentFirecall,
} from './monitorLink';

const BASE_LAYERS = ['basemap_hdpi', 'basemap_ortofoto'];
const WMS_LAYERS = ['adressen', 'floodarea'];

describe('normalizeMonitorConfig', () => {
  it('zeigt die Kopfleiste und folgt der Sprache des Browsers, wenn nichts gesetzt ist', () => {
    const config = normalizeMonitorConfig({ display: { theme: 'light' } }, BASE_LAYERS, WMS_LAYERS);
    expect(config.display.showHeader).toBe(true);
    expect(config.display.language).toBe('auto');
  });

  it('verwirft unbekannte Sprachen und Nicht-Wahrheitswerte', () => {
    const config = normalizeMonitorConfig(
      { display: { showHeader: 'nein', language: 'fr' } },
      BASE_LAYERS,
      WMS_LAYERS,
    );
    expect(config.display.showHeader).toBe(true);
    expect(config.display.language).toBe('auto');
  });

  it('blendet die Funktionen der Eingeteilten nur auf ausdrücklichen Wunsch aus', () => {
    const read = (details: unknown) =>
      normalizeMonitorConfig({ details }, BASE_LAYERS, WMS_LAYERS).details.hideCrewQualifications;
    expect(read(undefined)).toBe(false);
    expect(read({ hideCrewQualifications: 'ja' })).toBe(false);
    expect(read({ hideCrewQualifications: true })).toBe(true);
  });

  it('liefert die Vorgabe für leere oder kaputte Eingaben', () => {
    expect(normalizeMonitorConfig(undefined, BASE_LAYERS, WMS_LAYERS)).toEqual(
      DEFAULT_MONITOR_CONFIG,
    );
    expect(normalizeMonitorConfig('quatsch', BASE_LAYERS, WMS_LAYERS)).toEqual(
      DEFAULT_MONITOR_CONFIG,
    );
  });

  it('übernimmt gültige Werte', () => {
    const config = normalizeMonitorConfig(
      {
        view: 'details',
        map: {
          baseLayer: 'basemap_ortofoto',
          overlays: ['hydrants', 'route'],
          wmsOverlays: ['adressen'],
          zoom: 15,
          fitItems: false,
        },
        details: { sections: ['crew', 'firecall'], hideCrewQualifications: true },
        display: { theme: 'light', fontScale: 1.5, maxAgeHours: 6, showHeader: false, language: 'en' },
      },
      BASE_LAYERS,
      WMS_LAYERS,
    );
    expect(config).toEqual({
      view: 'details',
      map: {
        baseLayer: 'basemap_ortofoto',
        overlays: ['hydrants', 'route'],
        wmsOverlays: ['adressen'],
        zoom: 15,
        fitItems: false,
      },
      details: { sections: ['crew', 'firecall'], hideCrewQualifications: true },
      display: { theme: 'light', fontScale: 1.5, maxAgeHours: 6, showHeader: false, language: 'en' },
    });
  });

  it('verwirft unbekannte Ebenen und Abschnitte, ohne Doppelte', () => {
    const config = normalizeMonitorConfig(
      {
        map: {
          baseLayer: 'gibtsnicht',
          overlays: ['hydrants', 'hydrants', 'boese'],
          wmsOverlays: ['floodarea', 'javascript:alert(1)'],
        },
        details: { sections: ['vehicles', 'x', 'vehicles'] },
      },
      BASE_LAYERS,
      WMS_LAYERS,
    );
    expect(config.map.baseLayer).toBe(DEFAULT_MONITOR_CONFIG.map.baseLayer);
    expect(config.map.overlays).toEqual(['hydrants']);
    expect(config.map.wmsOverlays).toEqual(['floodarea']);
    expect(config.details.sections).toEqual(['vehicles']);
  });

  it('begrenzt Zoom, Schriftgröße und Zeitfenster', () => {
    const config = normalizeMonitorConfig(
      {
        map: { zoom: 40 },
        display: { fontScale: 9, maxAgeHours: -3 },
      },
      BASE_LAYERS,
      WMS_LAYERS,
    );
    expect(config.map.zoom).toBe(19);
    expect(config.display.fontScale).toBe(2);
    expect(config.display.maxAgeHours).toBe(1);
  });
});

describe('pickCurrentFirecall', () => {
  const now = Date.parse('2026-12-14T12:00:00Z');

  it('nimmt den neuesten nicht gelöschten Einsatz im Zeitfenster', () => {
    const picked = pickCurrentFirecall(
      [
        { id: 'alt', date: '2026-12-14T08:00:00Z' },
        { id: 'geloescht', date: '2026-12-14T11:50:00Z', deleted: true },
        { id: 'neu', date: '2026-12-14T11:00:00Z' },
      ],
      now,
      12,
    );
    expect(picked?.id).toBe('neu');
  });

  it('liefert nichts, wenn der letzte Einsatz zu alt ist', () => {
    expect(
      pickCurrentFirecall([{ id: 'a', date: '2026-12-13T10:00:00Z' }], now, 12),
    ).toBeUndefined();
  });

  it('ignoriert Einsätze ohne lesbares Datum', () => {
    expect(
      pickCurrentFirecall([{ id: 'a', date: 'kaputt' }, { id: 'b' }], now, 12),
    ).toBeUndefined();
  });

  it('lässt einen Einsatz in der Zukunft zu (Uhrzeit von Hand gesetzt)', () => {
    expect(
      pickCurrentFirecall([{ id: 'a', date: '2026-12-14T12:30:00Z' }], now, 12)
        ?.id,
    ).toBe('a');
  });
});

describe('monitorPaletteMode', () => {
  it('folgt bei „system" der Einstellung des Browsers', () => {
    expect(monitorPaletteMode('system', true)).toBe('dark');
    expect(monitorPaletteMode('system', false)).toBe('light');
  });

  it('bleibt bei festem Schema unabhängig vom Browser', () => {
    expect(monitorPaletteMode('dark', false)).toBe('dark');
    expect(monitorPaletteMode('light', true)).toBe('light');
  });
});

describe('normalizeMonitorConfig: Farbschema', () => {
  it('übernimmt „system"', () => {
    const config = normalizeMonitorConfig(
      { display: { theme: 'system' } },
      BASE_LAYERS,
      WMS_LAYERS,
    );
    expect(config.display.theme).toBe('system');
  });
});

describe('normalizeMonitorConfig: Ebenen der App', () => {
  it('übernimmt die Daten-Ebenen der Hauptkarte', () => {
    const overlays = [
      'saugstellen',
      'risikoobjekte',
      'mapLayers',
      'pegelstaende',
      'wetterstationen',
      'stromausfaelle',
      'verkehr',
      'hoehenlinien',
      'streckenkilometer',
    ];
    const config = normalizeMonitorConfig(
      { map: { overlays } },
      BASE_LAYERS,
      WMS_LAYERS,
    );
    expect(config.map.overlays).toEqual(overlays);
  });

  it('zeigt in der Vorgabe Saugstellen, Objekte und die Kartenebenen des Einsatzes', () => {
    expect(DEFAULT_MONITOR_CONFIG.map.overlays).toEqual(
      expect.arrayContaining(['saugstellen', 'risikoobjekte', 'mapLayers']),
    );
  });
});
