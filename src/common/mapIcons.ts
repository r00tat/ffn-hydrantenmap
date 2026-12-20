/**
 * Symbole der Elemente auf der Karte — ohne Leaflet, damit Karte (Browser) und
 * Kartenausschnitt im Bericht (Server, `staticMap.ts`) dieselben Bilder in
 * derselben Größe zeigen. Die Elementklassen bauen daraus ihr `L.icon`.
 */
import type { FirecallItem, TacticalUnitType } from '../components/firebase/firestore';
import { iconKeys } from '../components/FirecallItems/elements/icons';
import { markerIconDataUrl, vehicleIconDataUrl } from './markerSvg';
import { vehicleMarkerColor } from './vehicle-utils';

export interface MapIconSpec {
  /** Pfad unter `public/`, `data:`-URL oder absolute Adresse. */
  url: string;
  size: [number, number];
  /** Punkt des Bildes, der auf der Position liegt; fehlt er: Bildmitte (wie Leaflet). */
  anchor?: [number, number];
  popupAnchor?: [number, number];
}

/** Anker eines Symbols, mit Leaflets Vorgabe (Bildmitte), wenn keiner gesetzt ist. */
export function iconAnchor(spec: MapIconSpec): [number, number] {
  return spec.anchor ?? [Math.round(spec.size[0] / 2), Math.round(spec.size[1] / 2)];
}

/** Feste Symbole, die mehrere Elementarten teilen. */
export const MAP_ICONS = {
  fallback: { url: '/icons/marker.svg', size: [24, 24], anchor: [12, 12], popupAnchor: [0, 0] },
  assp: { url: '/icons/assp.svg', size: [30, 30], anchor: [15, 30], popupAnchor: [0, -25] },
  wasserstand: {
    url: '/icons/wasserstand.svg',
    size: [30, 30],
    anchor: [15, 30],
    popupAnchor: [0, -25],
  },
  el: { url: '/icons/el.svg', size: [30, 30], anchor: [15, 30], popupAnchor: [0, -25] },
  marker: { url: '/icons/marker.svg', size: [30, 30], anchor: [15, 30], popupAnchor: [0, -25] },
  circle: { url: '/icons/circle.svg', size: [11, 11], anchor: [6, 6], popupAnchor: [0, 0] },
  linie: { url: '/icons/linie.svg', size: [24, 24], anchor: [12, 12], popupAnchor: [0, 0] },
  flaeche: { url: '/icons/flaeche.svg', size: [24, 24], anchor: [12, 12], popupAnchor: [0, 0] },
  leitung: { url: '/icons/leitung.svg', size: [24, 24], anchor: [12, 12], popupAnchor: [0, 0] },
  // Vorgeschlagener Standort einer Verstärkerpumpe der Löschwasserförderung.
  // Berechnet und gezeichnet, nicht gespeichert — siehe
  // docs/loeschwasserfoerderung.md.
  pumpe: { url: '/icons/pumpe.svg', size: [22, 22], anchor: [11, 11], popupAnchor: [0, -6] },
  drawing: {
    url: '/icons/zeichnung.svg',
    size: [24, 24],
    anchor: [12, 12],
    popupAnchor: [0, 0],
  },
  layer: { url: '/icons/layer.svg', size: [24, 24], anchor: [12, 12], popupAnchor: [0, 0] },
} satisfies Record<string, MapIconSpec>;

export const UNIT_TYPE_ICONS: Record<TacticalUnitType, string> = {
  einheit: '/icons/taktische_zeichen/Formation_von_Kraeften/Einheit.png',
  trupp: '/icons/taktische_zeichen/Formation_von_Kraeften/Trupp.png',
  gruppe: '/icons/taktische_zeichen/Formation_von_Kraeften/Gruppe.png',
  zug: '/icons/taktische_zeichen/Formation_von_Kraeften/Zug.png',
  bereitschaft: '/icons/taktische_zeichen/Formation_von_Kraeften/Bereitschaft.png',
  abschnitt: '/icons/taktische_zeichen/Formation_von_Kraeften/Abschnitt.png',
  bezirk: '/icons/taktische_zeichen/Formation_von_Kraeften/Bezirk.png',
  lfv: '/icons/taktische_zeichen/Formation_von_Kraeften/LFV.png',
  oebfv: '/icons/taktische_zeichen/Formation_von_Kraeften/OEBFV.png',
};

const HYDRANT_ICON = { size: [26, 31], anchor: [13, 28], popupAnchor: [1, -22] } as const;

export function hydrantIconSpec(hydrant: { typ?: string; fuellhydrant?: string }): MapIconSpec {
  const url =
    hydrant.typ !== 'Überflurhydrant'
      ? '/icons/unterflur-hydrant-icon.png'
      : hydrant.fuellhydrant?.toLowerCase() === 'ja'
        ? '/icons/hydrant-icon-fuellen.png'
        : '/icons/hydrant.png';
  return {
    url,
    size: [...HYDRANT_ICON.size],
    anchor: [...HYDRANT_ICON.anchor],
    popupAnchor: [...HYDRANT_ICON.popupAnchor],
  };
}

/** Stecknadel in der Farbe des Elements (Marker ohne Zeichen, Einsatzort). */
export function pinIconSpec(color: string): MapIconSpec {
  return {
    url: markerIconDataUrl(color),
    size: [30, 30],
    anchor: [15, 30],
    popupAnchor: [0, -25],
  };
}

export function markerIconSpec(marker: {
  zeichen?: string;
  iconUrl?: string;
  color?: string;
}): MapIconSpec {
  const custom = marker.zeichen ? iconKeys[marker.zeichen] : undefined;
  if (custom?.url) {
    return { url: custom.url, size: [custom.width || 24, custom.height || 24] };
  }
  if (marker.iconUrl) return { url: marker.iconUrl, size: [24, 24] };
  return pinIconSpec('' + marker.color);
}

export function vehicleIconSpec(vehicle: {
  name?: string;
  fw?: string;
  color?: string;
  fremd?: string | boolean;
}): MapIconSpec {
  return {
    url: vehicleIconDataUrl({
      name: vehicle.name || '',
      fw: vehicle.fw || '',
      color: vehicleMarkerColor(vehicle),
    }),
    size: [45, 20],
    anchor: [20, 0],
    popupAnchor: [0, 0],
  };
}

export function tacticalUnitIconSpec(unitType?: TacticalUnitType): MapIconSpec {
  return { url: UNIT_TYPE_ICONS[unitType ?? 'einheit'] ?? UNIT_TYPE_ICONS.einheit, size: [24, 24] };
}

export function rohrIconSpec(art = ''): MapIconSpec {
  const kind = art.toLowerCase();
  return {
    url: `/icons/rohr${['b', 'c', 'ww', 'wasserwerfer'].includes(kind) ? '-' + kind : ''}.svg`,
    size: [24, 24],
    anchor: [12, 12],
    popupAnchor: [0, 0],
  };
}

/**
 * Symbol, das die Karte für ein Element an seiner Position zeigt. `undefined`
 * für Elemente ohne eigenes Symbol: Linien, Leitungen und Flächen zeichnen
 * ihren Verlauf, Zeichnungen ihre Striche, Tagebuch und Ebenen nichts.
 */
export function itemIconSpec(item: FirecallItem): MapIconSpec | undefined {
  const data = item as FirecallItem & Record<string, unknown>;
  switch (item.type) {
    case 'marker':
      return markerIconSpec(data as never);
    case 'location':
      return pinIconSpec('' + data.color);
    case 'vehicle':
      return vehicleIconSpec(data as never);
    case 'tacticalUnit':
      return tacticalUnitIconSpec(data.unitType as TacticalUnitType | undefined);
    case 'hydrant':
      return hydrantIconSpec(data as never);
    case 'rohr':
      return rohrIconSpec(String(data.art ?? ''));
    case 'assp':
      return MAP_ICONS.assp as MapIconSpec;
    case 'el':
      return MAP_ICONS.el as MapIconSpec;
    case 'wasserstand':
      return MAP_ICONS.wasserstand as MapIconSpec;
    case 'circle':
      return MAP_ICONS.circle as MapIconSpec;
    case 'line':
    case 'connection':
    case 'area':
    case 'drawing':
    case 'layer':
    case 'diary':
    case 'gb':
      return undefined;
    default:
      return MAP_ICONS.fallback as MapIconSpec;
  }
}
