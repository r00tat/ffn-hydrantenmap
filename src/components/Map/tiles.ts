import { TileLayerOptions } from 'leaflet';
import L from 'leaflet';
import {
  clampOpacity,
  isRenderableMapLayer,
  uniqueOverlayNames,
  DEFAULT_MAP_OVERLAY_MAX_NATIVE_ZOOM,
  DEFAULT_MAP_OVERLAY_MAX_ZOOM,
  FirecallMapLayer,
  mapLayerOverlayName,
  parseMapLayerBounds,
  sanitizeAttribution,
} from '../../common/mapLayers';

// GetCapabilities-URLs der Dienste, Layer-IDs des Landes Burgenland und die
// Eigenheiten des WISA- und eHYD-Kachel-Caches (kein GetCapabilities, nur
// 512er-Kacheln, nur WMS 1.1.1/EPSG:3857): docs/kartenlayer.md

export interface TileOptions extends TileLayerOptions {
  [key: string]: any;
}

export interface TileConfig {
  name: string;
  url: string;
  options: TileOptions;
  description?: string;
  type?: 'WMTS' | 'WMS';
  enabled?: boolean;
}

export interface TileConfigs {
  [name: string]: TileConfig;
}

/**
 * Kantenlänge einer WMS-Kachel, wenn die Konfiguration nichts vorgibt.
 *
 * Leaflets Vorgabe wäre 256. 512 ist hier die bessere Grundeinstellung: Der
 * WISA-Cache beantwortet nur 512×512 und quittiert 256 mit `400`, und für die
 * übrigen WMS-Dienste bedeutet es ein Viertel der Anfragen bei gleicher
 * Auflösung — die Auflösung hängt am Verhältnis BBOX/Pixel, nicht an der
 * Kachelgröße, `maxNativeZoom` bleibt also unberührt. Siehe
 * docs/kartenlayer.md.
 *
 * Gilt nur für WMS. XYZ-/WMTS-Kacheln kommen fertig in 256 vom Server; dort
 * bleibt es bei Leaflets Vorgabe.
 */
export const DEFAULT_WMS_TILE_SIZE = 512;

/**
 * Wird der Layer als WMS angefragt?
 *
 * Alles ohne `type` ist ein Kachel-Layer (XYZ/WMTS) und geht an `TileLayer`,
 * `type: 'WMS'` an `WMSTileLayer`. Die Unterscheidung steht hier und nicht als
 * Bedingung im JSX, damit die beiden Listen im Kartenaufbau nachweislich
 * dieselbe Menge aufteilen.
 */
export function isWmsLayer(config: TileConfig): boolean {
  return config.type === 'WMS';
}

/** Kachelgröße eines WMS-Layers: aus der Konfiguration, sonst der Standard. */
export function wmsTileSize(config: TileConfig): number | L.Point {
  return config.options?.tileSize ?? DEFAULT_WMS_TILE_SIZE;
}

export const availableLayers: TileConfigs = {
  basemap_ortofoto: {
    name: 'Orthofoto',
    url: 'https://maps{s}.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/{z}/{y}/{x}.jpeg',
    options: {
      maxNativeZoom: 19,
      maxZoom: 24,
      attribution:
        'Datenquelle: <a href="https://www.basemap.at">basemap.at</a>',
      subdomains: ['neu'],
      type: 'normal',
      format: 'jpeg',
      bounds: [
        [46.35877, 8.782379],
        [49.037872, 17.189532],
      ],
    },
  },

  basemap_hdpi: {
    name: 'Basemap',
    url: 'https://maps{s}.wien.gv.at/basemap/bmaphidpi/normal/google3857/{z}/{y}/{x}.jpeg',
    // 'https://maps{s}.wien.gv.at/basemap/bmaphidpi/normal/google3857/{z}/{y}/{x}.jpeg',
    options: {
      maxNativeZoom: 19,
      maxZoom: 24,
      attribution:
        'Datenquelle: <a href="https://www.basemap.at">basemap.at</a>',
      subdomains: ['neu'],
      type: 'normal',
      format: 'jpeg',
      bounds: [
        [46.35877, 8.782379],
        [49.037872, 17.189532],
      ],
    },
  },

  basemap_grey: {
    name: 'Basemap grau',
    url: 'https://maps{s}.wien.gv.at/basemap/bmapgrau/normal/google3857/{z}/{y}/{x}.png',
    options: {
      maxNativeZoom: 19,
      maxZoom: 24,
      attribution:
        'Datenquelle: <a href="https://www.basemap.at">basemap.at</a>',
      subdomains: ['neu'],
      type: 'normal',
      format: 'png',
      bounds: [
        [46.35877, 8.782379],
        [49.037872, 17.189532],
      ],
    },
  },

  openstreetmap: {
    name: 'Openstreetmap',
    // Ohne `a.`/`b.`/`c.`: Die Subdomains sind laut Nutzungsrichtlinie der
    // OSM-Server veraltet (HTTP/2 macht sie überflüssig). Wer gegen die
    // Richtlinie verstößt, bekommt eine Kachel „Access blocked" (403):
    // https://operations.osmfoundation.org/policies/tiles/
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    options: {
      maxNativeZoom: 19,
      maxZoom: 24,
      // Leaflet braucht eine nicht leere Liste, auch ohne `{s}` in der URL.
      subdomains: [''],
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    },
  },

  opentopomap: {
    name: 'Opentopomap',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    options: {
      // OpenTopoMap liefert Kacheln nur bis Zoom 17. maxNativeZoom muss auf 17
      // gesetzt werden, damit Leaflet die 17er-Kacheln für Zoom 18-24 hochskaliert
      // (Overzoom) statt nicht existierende 18er/19er-Kacheln anzufordern (leere Karte).
      maxNativeZoom: 17,
      maxZoom: 24,
      subdomains: ['a', 'b', 'c'],
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, SRTM | &copy; <a href="http://opentopomap.org/">OpenTopoMap</a> (<a href="https://creativecommons.org/licenses/by-sa/3.0/">CC-BY-SA</a>)',
    },
  },

  orthofoto_bgld: {
    name: 'Orthofoto Burgenland',
    url: 'https://gisenterprise.bgld.gv.at/arcgis/services/public/Orthofoto/MapServer/WMSServer?',
    type: 'WMS',
    options: {
      maxNativeZoom: 19,
      maxZoom: 24,
      attribution:
        '<a href="https://geodaten.bgld.gv.at">Land Burgenland</a> (CC BY 4.0)',
      format: 'image/jpeg',
      subdomains: [''],
      layers: '1',
      transparent: false,
      uppercase: true,
      bounds: [
        [46.82, 15.98],
        [48.16, 17.17],
      ],
    },
  },
};

export const overlayLayers: TileConfigs = {
  adressen: {
    name: 'Adressen',
    url: 'https://maps{s}.wien.gv.at/basemap/bmapoverlay/normal/google3857/{z}/{y}/{x}.png',
    options: {
      maxNativeZoom: 19,
      maxZoom: 24,
      attribution:
        'Datenquelle: <a href="https://www.basemap.at">basemap.at</a>',
      subdomains: ['neu'],
      type: 'normal',
      format: 'png',
      bounds: [
        [46.35877, 8.782379],
        [49.037872, 17.189532],
      ],
    },
    enabled: true,
  },

  // Die vier WISA-Overlays (oberflaechenwasser, riskareas, floodarea,
  // floodarea_river) laufen über einen Kachel-Cache, nicht über einen
  // WMS-Server: nur GetMap, nur VERSION=1.1.1 mit SRS=EPSG:3857, und
  // ausschließlich 512x512 — jede andere Kantenlänge beantwortet der Dienst
  // mit `400`. Das `tileSize` steht deshalb an jedem der vier Layer, obwohl es
  // dem Standard entspricht: Es ist hier eine Zusage des Dienstes, kein
  // Vorschlag. maxNativeZoom 19 ist ebenso die gemessene Obergrenze des
  // Caches. Der Cache liegt unter `wisa-rmp2021`; der frühere Pfad
  // `wisa_hw_risiko` antwortet seit Ende 2026 auf jede Anfrage mit `400`, die
  // Ebenen blieben dann leer. Layerkatalog und Messwerte: docs/kartenlayer.md
  oberflaechenwasser: {
    name: 'Hochwasser Oberflächenwasser',
    // https://tiles.lfrz.gv.at/wisa-rmp2021?LAYERS=ofa_maxd&FORMAT=image%2Fpng&TRANSPARENT=TRUE&TILED=true&SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&STYLES=&SRS=EPSG%3A3857&BBOX=1876070.7619702,6099063.7000818,1877293.7544226,6100286.6925342&WIDTH=512&HEIGHT=512
    url: 'https://tiles.lfrz.gv.at/wisa-rmp2021?',
    type: 'WMS',
    options: {
      maxNativeZoom: 19,
      maxZoom: 24,
      attribution:
        '<a href="https://maps.wisa.bmluk.gv.at/rmp2021/">Wasser Informationssystem AUSTRIA</a>',
      subdomains: ['neu'],
      type: 'normal',
      format: 'image/png',
      layers: 'ofa_maxd',
      tileSize: 512,
      transparent: true,
      uppercase: true,
      bounds: [
        [46.35877, 8.782379],
        [49.037872, 17.189532],
      ],
    },
  },
  riskareas: {
    name: 'Hochwasser Risikogebiete',
    // https://tiles.lfrz.gv.at/wisa-rmp2021?LAYERS=hwrisiko_risikobewertung&FORMAT=image%2Fpng&TRANSPARENT=TRUE&TILED=true&SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&STYLES=&SRS=EPSG%3A3857&BBOX=1876070.7619702,6099063.7000818,1877293.7544226,6100286.6925342&WIDTH=512&HEIGHT=512
    url: 'https://tiles.lfrz.gv.at/wisa-rmp2021?',
    type: 'WMS',
    options: {
      maxNativeZoom: 19,
      maxZoom: 24,
      attribution:
        '<a href="https://maps.wisa.bmluk.gv.at/rmp2021/">Wasser Informationssystem AUSTRIA</a>',
      subdomains: ['neu'],
      type: 'normal',
      format: 'image/png',
      layers: 'hwrisiko_risikobewertung',
      tileSize: 512,
      transparent: true,
      uppercase: true,
      bounds: [
        [46.35877, 8.782379],
        [49.037872, 17.189532],
      ],
    },
  },
  floodarea: {
    name: 'Hochwasser Überflutungsgebiete',
    // https://tiles.lfrz.gv.at/wisa-rmp2021?LAYERS=hwrisiko_gefahren_ueff&FORMAT=image%2Fpng&TRANSPARENT=TRUE&TILED=true&SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&STYLES=&SRS=EPSG%3A3857&BBOX=1877293.7544226,6097840.7076294,1878516.746875,6099063.7000818&WIDTH=512&HEIGHT=512
    // https://tiles.lfrz.gv.at/wisa-rmp2021?LAYERS=hwrisiko_vgd&FORMAT=image%2Fpng&TRANSPARENT=TRUE&TILED=true&SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&STYLES=&SRS=EPSG%3A3857&BBOX=1877293.7544226,6097840.7076294,1878516.746875,6099063.7000818&WIDTH=512&HEIGHT=512
    // https://tiles.lfrz.gv.at/wisa-rmp2021?LAYERS=hwrisiko_apsfr&FORMAT=image%2Fpng&TRANSPARENT=TRUE&TILED=true&SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&STYLES=&SRS=EPSG%3A3857&BBOX=1877293.7544226,6097840.7076294,1878516.746875,6099063.7000818&WIDTH=512&HEIGHT=512
    url: 'https://tiles.lfrz.gv.at/wisa-rmp2021?',
    type: 'WMS',
    options: {
      maxNativeZoom: 19,
      maxZoom: 24,
      attribution:
        '<a href="https://maps.wisa.bmluk.gv.at/rmp2021/">Wasser Informationssystem AUSTRIA</a>',
      subdomains: ['neu'],
      type: 'normal',
      format: 'image/png',
      layers: 'hwrisiko_gefahren_ueff',
      tileSize: 512,
      transparent: true,
      uppercase: true,
      bounds: [
        [46.35877, 8.782379],
        [49.037872, 17.189532],
      ],
    },
  },

  naturgefahren_bgld: {
    name: 'Naturgefahren Burgenland',
    url: 'https://gisenterprise.bgld.gv.at/arcgis/services/public/Nur_Flaechenwidmung/MapServer/WMSServer?',
    type: 'WMS',
    options: {
      maxNativeZoom: 19,
      maxZoom: 24,
      attribution:
        '<a href="https://geodaten.bgld.gv.at">Land Burgenland</a> (CC BY 4.0)',
      format: 'image/png',
      subdomains: [''],
      layers: '5',
      transparent: true,
      uppercase: true,
      bounds: [
        [46.83, 15.99],
        [48.12, 17.16],
      ],
    },
  },

  schutzgebiete_bgld: {
    name: 'Schutz-/Schongebiete Burgenland',
    url: 'https://gisenterprise.bgld.gv.at/arcgis/services/public/Nur_Flaechenwidmung/MapServer/WMSServer?',
    type: 'WMS',
    description:
      'Natur-, Landschafts-, Trinkwasserschutzgebiete',
    options: {
      maxNativeZoom: 19,
      maxZoom: 24,
      attribution:
        '<a href="https://geodaten.bgld.gv.at">Land Burgenland</a> (CC BY 4.0)',
      format: 'image/png',
      subdomains: [''],
      layers: '2',
      transparent: true,
      uppercase: true,
      bounds: [
        [46.76, 15.93],
        [48.29, 17.28],
      ],
    },
  },

  // Lufträume aus dem freien SDI-WMS von Austro Control — als Ersatz für die
  // UAS-Geozonen, deren ED-269-Datensatz keine Nutzungsrechte hat. Es sind
  // NICHT die verbindlichen Geozonen; das steht deshalb in der
  // Quellenangabe, samt Link auf den offiziellen Dronespace-Viewer.
  // Der Dienst lehnt jede Anfrage mit fremdem `Origin`-Header mit 403 ab:
  // Leaflets <img>-Kacheln gehen durch, CORS-Abrufe (3D-Textur, Capabilities
  // im Browser) nicht. Layerwahl und Bedingungen: docs/kartenlayer.md
  luftraum_austrocontrol: {
    name: 'Luftraum Austro Control',
    url: 'https://sdigeo-free.austrocontrol.at/geoserver/free/wms?',
    type: 'WMS',
    description:
      'Kontrollzonen, Flugbeschränkungs-, Gefahren- und Reservierungsgebiete, Modellflugplätze, Nationalparks',
    options: {
      maxNativeZoom: 19,
      maxZoom: 24,
      attribution:
        '&copy; <a href="https://sdimd-free.austrocontrol.at">Austro Control</a> — Lufträume, <b>nicht</b> die verbindlichen UAS-Geozonen: <a href="https://utm.dronespace.at/avm/">Dronespace</a>',
      format: 'image/png',
      subdomains: [''],
      layers: 'CTR,MCTR,MATZ,R,D,TRA,MODEL_AF,NATIONALPARKS',
      transparent: true,
      uppercase: true,
      bounds: [
        [46.35877, 8.782379],
        [49.037872, 17.189532],
      ],
    },
  },

  floodarea_river: {
    name: 'Hochwasser Überflutung Flüsse',
    // https://tiles.lfrz.gv.at/wisa-rmp2021?LAYERS=hwrisiko_gefahren_ueff&FORMAT=image%2Fpng&TRANSPARENT=TRUE&TILED=true&SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&STYLES=&SRS=EPSG%3A3857&BBOX=1877293.7544226,6097840.7076294,1878516.746875,6099063.7000818&WIDTH=512&HEIGHT=512
    // https://tiles.lfrz.gv.at/wisa-rmp2021?LAYERS=hwrisiko_vgd&FORMAT=image%2Fpng&TRANSPARENT=TRUE&TILED=true&SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&STYLES=&SRS=EPSG%3A3857&BBOX=1877293.7544226,6097840.7076294,1878516.746875,6099063.7000818&WIDTH=512&HEIGHT=512
    // https://tiles.lfrz.gv.at/wisa-rmp2021?LAYERS=hwrisiko_apsfr&FORMAT=image%2Fpng&TRANSPARENT=TRUE&TILED=true&SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&STYLES=&SRS=EPSG%3A3857&BBOX=1877293.7544226,6097840.7076294,1878516.746875,6099063.7000818&WIDTH=512&HEIGHT=512
    url: 'https://tiles.lfrz.gv.at/wisa-rmp2021?',
    type: 'WMS',
    options: {
      maxNativeZoom: 19,
      maxZoom: 24,
      attribution:
        '<a href="https://maps.wisa.bmluk.gv.at/rmp2021/">Wasser Informationssystem AUSTRIA</a>',
      subdomains: ['neu'],
      type: 'normal',
      format: 'image/png',
      layers: 'hwrisiko_apsfr',
      tileSize: 512,
      transparent: true,
      uppercase: true,
      bounds: [
        [46.35877, 8.782379],
        [49.037872, 17.189532],
      ],
    },
  },

  // Gewässernetz aus dem eHYD-Viewer (https://ehyd.gv.at, Kürzel `gew`).
  // Derselbe Kachel-Cache wie bei WISA, nur unter `/ehyd`, mit denselben
  // Grenzen: nur GetMap, VERSION 1.1.1 mit EPSG:3857, nur 512x512 (256 →
  // `400`), kein GetCapabilities, kein Referer nötig. Anders als WISA ist der
  // Layer maßstabsbegrenzt: ab Leaflet-Zoom 17 liefert der Cache nur noch
  // leere Kacheln, deshalb maxNativeZoom 16 — Leaflet vergrößert darüber die
  // Kacheln von Zoom 16, statt die Flüsse verschwinden zu lassen. Der See ist
  // flächig gefüllt; die Ebene bleibt deshalb standardmäßig aus.
  // Messwerte und warum die Hochwasserwarnung kein Kachel-Layer ist:
  // docs/kartenlayer.md
  gewaessernetz_ehyd: {
    name: 'Gewässernetz (eHYD)',
    // https://tiles.lfrz.gv.at/ehyd?REQUEST=GetMap&SERVICE=WMS&VERSION=1.1.1&FORMAT=image%2Fpng&STYLES=&TRANSPARENT=TRUE&LAYERS=gewaesser&TILED=true&WIDTH=512&HEIGHT=512&SRS=EPSG%3A3857&BBOX=1780677.0108589828%2C6046474.685520921%2C1800244.8900999327%2C6066042.564761871
    url: 'https://tiles.lfrz.gv.at/ehyd?',
    type: 'WMS',
    description: 'Flüsse, Bäche und Seen mit Namen und Fließrichtung',
    options: {
      maxNativeZoom: 16,
      maxZoom: 24,
      attribution:
        'Gewässernetz: <a href="https://ehyd.gv.at">eHYD</a> (BMLUK)',
      format: 'image/png',
      subdomains: [''],
      layers: 'gewaesser',
      tileSize: 512,
      transparent: true,
      uppercase: true,
      bounds: [
        [46.35, 9.5],
        [49.05, 17.2],
      ],
    },
  },
};

export const createLayers = (
  configs: TileConfigs
): { [name: string]: L.TileLayer } => {
  const layers: { [name: string]: L.TileLayer } = {};
  Object.keys(configs).map((name) => {
    const layer = configs[name];
    layers[name] = L.tileLayer(layer.url, layer.options);
  });
  return layers;
};

/**
 * Eine eigene Kartenebene als `TileConfig`.
 *
 * Damit lässt sich eine vom Benutzer angelegte Ebene überall dort einsetzen,
 * wo bisher nur die fest eingebauten Ebenen aus `availableLayers` und
 * `overlayLayers` standen — insbesondere in der Textur der 3D-Ansicht.
 */
export function mapLayerToTileConfig(layer: FirecallMapLayer): TileConfig {
  const isWms = layer.overlayType === 'WMS';
  return {
    name: mapLayerOverlayName(layer),
    url: layer.url,
    type: isWms ? 'WMS' : 'WMTS',
    enabled: layer.enabled === true,
    ...(layer.beschreibung ? { description: layer.beschreibung } : {}),
    options: {
      maxZoom: layer.maxZoom ?? DEFAULT_MAP_OVERLAY_MAX_ZOOM,
      maxNativeZoom: layer.maxNativeZoom ?? DEFAULT_MAP_OVERLAY_MAX_NATIVE_ZOOM,
      attribution: sanitizeAttribution(layer.attribution),
      opacity: clampOpacity(layer.opacity),
      bounds: parseMapLayerBounds(layer.bounds),
      transparent: layer.transparent !== false,
      ...(isWms
        ? {
            layers: layer.wmsLayers ?? '',
            format: layer.format || 'image/png',
            uppercase: true,
            ...(layer.tileSize ? { tileSize: layer.tileSize } : {}),
          }
        : {}),
    },
  };
}

/**
 * Die darstellbaren eigenen Kartenebenen als `TileConfig`, in der Reihenfolge
 * ihrer Stapelung und mit denselben eindeutigen Namen wie im Layer-Control.
 *
 * Karte und 3D-Ansicht müssen dieselben Namen benutzen: die Sichtbarkeit einer
 * Überlagerung ist in Leaflet nur über ihren Namen zu erfahren.
 */
export function mapLayerTileConfigs(
  layers: FirecallMapLayer[]
): TileConfig[] {
  const renderable = layers.filter(isRenderableMapLayer);
  const names = uniqueOverlayNames(renderable);
  return renderable.map((layer, index) => ({
    ...mapLayerToTileConfig(layer),
    name: names[index],
  }));
}

/**
 * Ein Schlüssel, der sich bei jeder Änderung ändert, die Leaflet an einer
 * bestehenden Ebene **nicht** mehr übernimmt.
 *
 * `react-leaflet` aktualisiert an einer laufenden Kachelebene nur `opacity` und
 * `zIndex`, bei einer reinen Kachelebene zusätzlich die URL. Ein geänderter
 * `LAYERS`-Wert, ein anderes Format, eine andere Begrenzung — und bei WMS sogar
 * eine andere Adresse — würden sonst erst nach einem Neuladen der Seite
 * sichtbar. Als React-Key sorgt dieser Wert dafür, dass die Ebene stattdessen
 * neu aufgebaut wird.
 */
export function mapLayerConfigKey(config: TileConfig): string {
  const {
    layers,
    format,
    transparent,
    tileSize,
    bounds,
    maxZoom,
    maxNativeZoom,
    attribution,
  } = config.options;
  return JSON.stringify([
    config.name,
    config.type,
    config.url,
    layers,
    format,
    transparent,
    tileSize,
    bounds,
    maxZoom,
    maxNativeZoom,
    attribution,
  ]);
}
