/**
 * Kartenausschnitt für den Einsatzbericht, am Server gezeichnet.
 *
 * Kacheln von basemap.at in der Standardkarte der App („Basemap", bmaphidpi),
 * darüber die Elemente des Einsatzes so, wie die Karte der App sie zeigt:
 * dieselben Symbole in derselben Größe (`common/mapIcons.ts`), Linien,
 * Leitungen samt Straßenverlauf, Flächen, Kreise und Zeichnungen in ihren
 * Farben. Was fehlt, sind Beschriftungen aus Popups und Tooltips und die
 * Wasserstandsbänder (die stehen am Element in der Tabelle).
 *
 * Gezeichnet wird wie auf einem Bildschirm mit doppelter Pixeldichte: ein
 * Ausschnitt von 800 × 500 Kartenpixeln als Bild von 1600 × 1000. So passen
 * die 512-px-Kacheln von bmaphidpi ohne Umrechnen, und Symbole und
 * Linienstärken stehen im selben Verhältnis zur Karte wie in der App.
 *
 * Scheitert die Karte (keine Kacheln, kein Netz), entsteht der Bericht ohne
 * sie und die Archivierung vermerkt das — an der Karte darf das Archiv nicht
 * hängen. Ein Symbol, das sich nicht laden lässt, fehlt nur selbst.
 */
import 'server-only';

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { iconAnchor, type MapIconSpec } from '../../common/mapIcons';

/** Kachelgröße der Projektion (Kartenpixel). */
const TILE_SIZE = 256;
/** Pixeldichte des Bildes gegenüber Kartenpixeln. */
const SCALE = 2;
// Wie die Karte der App (`tiles.ts`, Subdomain `neu`): Die früheren Hosts
// maps1–maps3 antworten nicht mehr, mit ihnen fehlten drei von vier Kacheln.
export const TILE_URL = (z: number, x: number, y: number) =>
  `https://mapsneu.wien.gv.at/basemap/bmaphidpi/normal/google3857/${z}/${y}/${x}.jpeg`;

/** Ausschnitt in Kartenpixeln. */
const VIEW_WIDTH = 800;
const VIEW_HEIGHT = 500;
export const MAP_WIDTH = VIEW_WIDTH * SCALE;
export const MAP_HEIGHT = VIEW_HEIGHT * SCALE;
const MAX_ZOOM = 18;
const MIN_ZOOM = 6;
const PADDING = 30;
/** Leaflets Vorgabe für die Linienstärke von Pfaden. */
const DEFAULT_WEIGHT = 3;

export type LatLng = [number, number];

/** Was auf die Karte kommt; gebaut aus den Elementen in `mapFeatures.ts`. */
export type MapFeature =
  | { kind: 'icon'; lat: number; lng: number; icon: MapIconSpec }
  | { kind: 'line'; positions: LatLng[]; color: string; opacity: number; weight?: number }
  | {
      kind: 'polygon';
      positions: LatLng[];
      color: string;
      opacity: number;
      fillOpacity: number;
    }
  | {
      kind: 'circle';
      lat: number;
      lng: number;
      radius: number;
      color: string;
      opacity: number;
      fill: boolean;
      fillOpacity: number;
    };

/** Web-Mercator in Kartenpixel bei Zoomstufe `z`. */
export function project(lat: number, lng: number, z: number): { x: number; y: number } {
  const scale = TILE_SIZE * 2 ** z;
  const sin = Math.sin((lat * Math.PI) / 180);
  return {
    x: ((lng + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
  };
}

const validCoordinate = ([lat, lng]: LatLng) =>
  Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 85 && Math.abs(lng) <= 180;

/** Alle Koordinaten eines Merkmals, Kreise mit ihrer Ausdehnung. */
function featureCoordinates(feature: MapFeature): LatLng[] {
  switch (feature.kind) {
    case 'icon':
      return [[feature.lat, feature.lng]];
    case 'circle': {
      const dLat = feature.radius / 111_320;
      const dLng = dLat / Math.max(Math.cos((feature.lat * Math.PI) / 180), 0.01);
      return [
        [feature.lat - dLat, feature.lng - dLng],
        [feature.lat + dLat, feature.lng + dLng],
      ];
    }
    default:
      return feature.positions;
  }
}

/** Größte Zoomstufe, bei der alle Koordinaten mit Rand ins Bild passen. */
export function fitZoom(
  coordinates: LatLng[],
  width = VIEW_WIDTH,
  height = VIEW_HEIGHT,
): number {
  for (let z = MAX_ZOOM; z > MIN_ZOOM; z -= 1) {
    const px = coordinates.map(([lat, lng]) => project(lat, lng, z));
    const w = Math.max(...px.map((p) => p.x)) - Math.min(...px.map((p) => p.x));
    const h = Math.max(...px.map((p) => p.y)) - Math.min(...px.map((p) => p.y));
    if (w <= width - 2 * PADDING && h <= height - 2 * PADDING) return Math.min(z, 18);
  }
  return MIN_ZOOM;
}

/**
 * Farbe für ein SVG-Attribut. Am Element steht, was jemand eingetragen hat —
 * nur Hex, `rgb()`/`rgba()` und Farbnamen kommen ins SVG, sonst die Vorgabe.
 */
export function safeColor(value: unknown, fallback: string): string {
  const color = typeof value === 'string' ? value.trim() : '';
  if (/^#[0-9a-f]{3,8}$/i.test(color)) return color;
  if (/^rgba?\(\s*[\d.\s%,]+\)$/i.test(color)) return color;
  if (/^[a-z]{3,20}$/i.test(color)) return color;
  return fallback;
}

const clamp01 = (value: number) => (Number.isFinite(value) ? Math.min(Math.max(value, 0), 1) : 1);

export type TileFetcher = (url: string) => Promise<Buffer | undefined>;
export type IconLoader = (url: string) => Promise<Buffer | undefined>;

const defaultFetcher: TileFetcher = async (url) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) return undefined;
  return Buffer.from(await res.arrayBuffer());
};

const PUBLIC_DIR = path.join(process.cwd(), 'public');
const MAX_ICON_BYTES = 2 * 1024 * 1024;

/**
 * Bild eines Symbols: `data:`-URL, Pfad unter `public/` (wie im Browser unter
 * `/icons/…`) oder — bei eigenen Markerbildern — eine Adresse im Netz.
 */
export const defaultIconLoader: IconLoader = async (url) => {
  if (url.startsWith('data:')) {
    const comma = url.indexOf(',');
    if (comma < 0) return undefined;
    const meta = url.slice(5, comma);
    const payload = url.slice(comma + 1);
    return meta.endsWith(';base64')
      ? Buffer.from(payload, 'base64')
      : Buffer.from(decodeURIComponent(payload), 'utf8');
  }
  if (url.startsWith('/') && !url.startsWith('//')) {
    const file = path.normalize(path.join(PUBLIC_DIR, decodeURIComponent(url.split('?')[0])));
    if (!file.startsWith(PUBLIC_DIR + path.sep)) return undefined;
    return readFile(file);
  }
  if (/^https:\/\//i.test(url)) {
    const res = await fetch(url, { signal: AbortSignal.timeout(5_000) });
    if (!res.ok) return undefined;
    const data = Buffer.from(await res.arrayBuffer());
    return data.length <= MAX_ICON_BYTES ? data : undefined;
  }
  return undefined;
};

/** Symbol als PNG in Bildgröße, als `data:`-URL fürs SVG. */
async function rasterizeIcon(data: Buffer, width: number, height: number): Promise<string> {
  const isSvg = data.subarray(0, 512).toString('utf8').includes('<svg');
  const png = await sharp(data, isSvg ? { density: 72 * SCALE * 2 } : {})
    .resize(Math.max(1, Math.round(width * SCALE)), Math.max(1, Math.round(height * SCALE)), {
      fit: 'fill',
    })
    .png()
    .toBuffer();
  return `data:image/png;base64,${png.toString('base64')}`;
}

/**
 * Zeichnet die Karte als JPEG. `undefined`, wenn es nichts zu zeichnen gibt
 * oder nicht eine einzige Kachel geladen werden konnte.
 */
export async function renderStaticMap(
  features: MapFeature[],
  fetchTile: TileFetcher = defaultFetcher,
  loadIcon: IconLoader = defaultIconLoader,
): Promise<Buffer | undefined> {
  const shown = features.filter((f) => {
    const coords = featureCoordinates(f);
    return coords.length > 0 && coords.every(validCoordinate);
  });
  const coordinates = shown.flatMap(featureCoordinates);
  if (coordinates.length === 0) return undefined;

  const z = fitZoom(coordinates);
  const all = coordinates.map(([lat, lng]) => project(lat, lng, z));
  const centerX = (Math.max(...all.map((p) => p.x)) + Math.min(...all.map((p) => p.x))) / 2;
  const centerY = (Math.max(...all.map((p) => p.y)) + Math.min(...all.map((p) => p.y))) / 2;
  const left = centerX - VIEW_WIDTH / 2;
  const top = centerY - VIEW_HEIGHT / 2;
  /** Kartenkoordinate → Bildpixel. */
  const toPx = (lat: number, lng: number) => {
    const p = project(lat, lng, z);
    return { x: (p.x - left) * SCALE, y: (p.y - top) * SCALE };
  };
  const pointList = (positions: LatLng[]) =>
    positions
      .map(([lat, lng]) => toPx(lat, lng))
      .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(' ');

  const tiles: { x: number; y: number }[] = [];
  for (let tx = Math.floor(left / TILE_SIZE); tx * TILE_SIZE < left + VIEW_WIDTH; tx += 1) {
    for (let ty = Math.floor(top / TILE_SIZE); ty * TILE_SIZE < top + VIEW_HEIGHT; ty += 1) {
      tiles.push({ x: tx, y: ty });
    }
  }
  const tileOut = TILE_SIZE * SCALE;
  const loaded = await Promise.all(
    tiles.map(async (t) => {
      try {
        const raw = await fetchTile(TILE_URL(z, t.x, t.y));
        if (!raw) return undefined;
        // bmaphidpi liefert 512 px je Kachel — genau die Bildgröße bei doppelter Dichte.
        const data: Buffer = await sharp(raw).resize(tileOut, tileOut).png().toBuffer();
        return { ...t, data };
      } catch {
        return undefined;
      }
    }),
  );
  const layers = loaded.filter((t): t is { x: number; y: number; data: Buffer } => !!t);
  if (layers.length === 0) return undefined;

  // Reihenfolge wie bei Leaflet: Pfade (Flächen, Kreise, Linien) unter den Symbolen.
  const order = { polygon: 0, circle: 1, line: 2, icon: 3 } as const;
  const sorted = [...shown].sort((a, b) => order[a.kind] - order[b.kind]);
  const iconCache = new Map<string, Promise<string | undefined>>();
  const iconHref = (spec: MapIconSpec) => {
    const key = `${spec.size.join('x')}|${spec.url}`;
    let cached = iconCache.get(key);
    if (!cached) {
      cached = loadIcon(spec.url)
        .then((data) => (data ? rasterizeIcon(data, spec.size[0], spec.size[1]) : undefined))
        .catch((err) => {
          console.warn(`map icon ${spec.url.slice(0, 80)} failed`, err);
          return undefined;
        });
      iconCache.set(key, cached);
    }
    return cached;
  };

  const parts = await Promise.all(
    sorted.map(async (f) => {
      switch (f.kind) {
        case 'polygon':
          return `<polygon points="${pointList(f.positions)}" fill="${f.color}" fill-opacity="${clamp01(f.fillOpacity)}" stroke="${f.color}" stroke-opacity="${clamp01(f.opacity)}" stroke-width="${DEFAULT_WEIGHT * SCALE}" stroke-linejoin="round"/>`;
        case 'line':
          return `<polyline points="${pointList(f.positions)}" fill="none" stroke="${f.color}" stroke-opacity="${clamp01(f.opacity)}" stroke-width="${(f.weight ?? DEFAULT_WEIGHT) * SCALE}" stroke-linecap="round" stroke-linejoin="round"/>`;
        case 'circle': {
          const c = toPx(f.lat, f.lng);
          const metersPerPixel =
            (40_075_016.686 * Math.cos((f.lat * Math.PI) / 180)) / (TILE_SIZE * 2 ** z);
          const r = (f.radius / metersPerPixel) * SCALE;
          return `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="${r.toFixed(1)}" fill="${f.fill ? f.color : 'none'}" fill-opacity="${clamp01(f.fillOpacity)}" stroke="${f.color}" stroke-opacity="${clamp01(f.opacity)}" stroke-width="${DEFAULT_WEIGHT * SCALE}"/>`;
        }
        case 'icon': {
          const href = await iconHref(f.icon);
          if (!href) return '';
          const p = toPx(f.lat, f.lng);
          const [ax, ay] = iconAnchor(f.icon);
          const x = p.x - ax * SCALE;
          const y = p.y - ay * SCALE;
          return `<image href="${href}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${f.icon.size[0] * SCALE}" height="${f.icon.size[1] * SCALE}"/>`;
        }
      }
    }),
  );

  const overlay = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${MAP_WIDTH}" height="${MAP_HEIGHT}">${parts.join('')}` +
      `<text x="${MAP_WIDTH - 10}" y="${MAP_HEIGHT - 10}" font-size="20" font-family="Helvetica, Arial, sans-serif" text-anchor="end" fill="#333">Grundkarte: basemap.at</text></svg>`,
  );

  // Erst auf eine Leinwand im Kachelraster, dann den Ausschnitt heraus:
  // sharp verlangt, dass jedes Teilbild ganz auf der Leinwand liegt.
  const originX = Math.floor(left / TILE_SIZE);
  const originY = Math.floor(top / TILE_SIZE);
  const cols = Math.max(...tiles.map((t) => t.x)) - originX + 1;
  const rows = Math.max(...tiles.map((t) => t.y)) - originY + 1;
  const offsetX = Math.round((left - originX * TILE_SIZE) * SCALE);
  const offsetY = Math.round((top - originY * TILE_SIZE) * SCALE);

  const canvas = await sharp({
    create: { width: cols * tileOut, height: rows * tileOut, channels: 3, background: '#eeeeee' },
  })
    .composite([
      ...layers.map((t) => ({
        input: t.data,
        left: (t.x - originX) * tileOut,
        top: (t.y - originY) * tileOut,
      })),
      { input: overlay, left: offsetX, top: offsetY },
    ])
    .png()
    .toBuffer();

  return sharp(canvas)
    .extract({ left: offsetX, top: offsetY, width: MAP_WIDTH, height: MAP_HEIGHT })
    .jpeg({ quality: 85 })
    .toBuffer();
}
