/**
 * Was der Kartenausschnitt im Bericht zeichnet — dieselben Regeln wie die
 * Kartenkomponenten der App, ohne Leaflet:
 *
 * - Symbole aus `itemIconSpec` (Marker, Fahrzeuge, Einheiten, Hydranten, …),
 * - Linien und Leitungen mit ihrem Straßenverlauf (`connectionDisplayPositions`)
 *   und dem kleinen Kreis an Anfang und Ende (`ConnectionComponent`), alle
 *   Punkte bei „Marker immer anzeigen",
 * - Flächen mit Füllung nach Deckkraft (`AreaComponent`),
 * - Kreise mit Radius in Metern und Symbol in der Mitte (`CircleMarker`),
 * - Zeichnungen Strich für Strich (`DrawingComponent`),
 * - Einsatzorte als Stecknadel in der Farbe ihres Status.
 */
import { connectionDisplayPositions, getConnectionPositions } from '../../common/connectionGeometry';
import type { FirecallExport } from '../../common/firecallBackup';
import { itemIconSpec, MAP_ICONS, pinIconSpec, type MapIconSpec } from '../../common/mapIcons';
import {
  LOCATION_STATUS_COLORS,
  type DrawingStroke,
  type FirecallItem,
  type LocationStatus,
  type MultiPointItem,
} from '../../components/firebase/firestore';
import { safeColor, type LatLng, type MapFeature } from './staticMap';

const NOT_ON_MAP = new Set(['diary', 'gb', 'layer']);

const num = (value: unknown, fallback: number): number => {
  const n = typeof value === 'number' ? value : Number.parseFloat(String(value ?? ''));
  return Number.isFinite(n) && n !== 0 ? n : fallback;
};

const validPositions = (positions: unknown[]): LatLng[] =>
  positions
    .filter(
      (p): p is [number, number] =>
        Array.isArray(p) &&
        typeof p[0] === 'number' &&
        typeof p[1] === 'number' &&
        !!p[0] &&
        !!p[1],
    )
    .map(([lat, lng]) => [lat, lng]);

function icon(lat: unknown, lng: unknown, spec: MapIconSpec): MapFeature[] {
  return typeof lat === 'number' && typeof lng === 'number' && lat && lng
    ? [{ kind: 'icon', lat, lng, icon: spec }]
    : [];
}

function itemFeatures(item: FirecallItem & Record<string, unknown>): MapFeature[] {
  switch (item.type) {
    case 'line':
    case 'connection': {
      const multi = item as unknown as MultiPointItem & Record<string, unknown>;
      const points = validPositions(getConnectionPositions(multi));
      const path = validPositions(connectionDisplayPositions(multi));
      if (path.length < 2) return [];
      // Vorgaben wie in den Klassen: Linie grün, Leitung blau.
      const fallback = item.type === 'line' ? 'green' : '#0000ff';
      const always = multi.alwaysShowMarker === 'true';
      return [
        {
          kind: 'line',
          positions: path,
          color: safeColor(multi.color, fallback),
          opacity: num(multi.opacity, 100) / 100,
        },
        ...points
          .filter((_, i) => always || i === 0 || i === points.length - 1)
          .flatMap(([lat, lng]) => icon(lat, lng, MAP_ICONS.circle as MapIconSpec)),
      ];
    }
    case 'area': {
      const multi = item as unknown as MultiPointItem & Record<string, unknown>;
      const points = validPositions(getConnectionPositions(multi));
      if (points.length < 3) return [];
      return [
        {
          kind: 'polygon',
          positions: points,
          color: safeColor(multi.color, 'blue'),
          opacity: 0.8,
          fillOpacity: num(multi.opacity, 50) / 100,
        },
        ...(multi.alwaysShowMarker === 'true'
          ? points.flatMap(([lat, lng]) => icon(lat, lng, MAP_ICONS.circle as MapIconSpec))
          : []),
      ];
    }
    case 'circle': {
      if (typeof item.lat !== 'number' || typeof item.lng !== 'number') return [];
      const opacity = num(item.opacity, 100) / 100;
      return [
        {
          kind: 'circle',
          lat: item.lat,
          lng: item.lng,
          radius: num(item.radius, 50),
          color: safeColor(item.color, 'green'),
          opacity,
          fill: item.fill === 'true',
          fillOpacity: opacity / 3,
        },
        ...icon(item.lat, item.lng, MAP_ICONS.circle as MapIconSpec),
      ];
    }
    case 'drawing': {
      const strokes = ((item as { strokes?: DrawingStroke[] }).strokes ?? [])
        .slice()
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      return strokes.flatMap((stroke): MapFeature[] => {
        const positions = validPositions(stroke.points ?? []);
        return positions.length > 1
          ? [
              {
                kind: 'line',
                positions,
                color: safeColor(stroke.color, '#000000'),
                opacity: 1,
                weight: num(stroke.width, 3),
              },
            ]
          : [];
      });
    }
    default: {
      const spec = itemIconSpec(item);
      return spec ? icon(item.lat, item.lng, spec) : [];
    }
  }
}

/** Alle Merkmale eines Einsatzes für den Kartenausschnitt. */
export function mapFeatures(
  backup: Pick<FirecallExport, 'items' | 'locations' | 'lat' | 'lng'>,
): MapFeature[] {
  const features = backup.items
    .filter((i) => i.deleted !== true && !NOT_ON_MAP.has(i.type))
    .flatMap((i) => itemFeatures(i as FirecallItem & Record<string, unknown>));
  for (const location of backup.locations ?? []) {
    if (location.deleted === true) continue;
    const status = (location.status || 'offen').toLowerCase() as LocationStatus;
    const color =
      LOCATION_STATUS_COLORS[status] ?? LOCATION_STATUS_COLORS['einsatz notwendig'];
    features.push(...icon(location.lat, location.lng, pinIconSpec(color)));
  }
  if (features.length === 0 && typeof backup.lat === 'number' && typeof backup.lng === 'number') {
    features.push(...icon(backup.lat, backup.lng, MAP_ICONS.marker as MapIconSpec));
  }
  return features;
}
