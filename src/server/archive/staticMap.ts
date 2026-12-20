/**
 * Übersichtskarte für den Archivbericht, am Server gezeichnet.
 *
 * Kacheln von basemap.at in der Standardkarte der App („Basemap", bmaphidpi),
 * darüber die Elemente des Einsatzes als Punkte mit
 * Nummer. Bewusst schlicht: Die Lage in voller Darstellung zeigt die Karte
 * der App; das Archiv braucht den Überblick, *wo* der Einsatz war und wie die
 * Elemente zueinander lagen. Die Koordinaten jedes Elements stehen ohnehin in
 * der Tabelle.
 *
 * Scheitert die Karte (keine Kacheln, kein Netz), entsteht der Bericht ohne
 * sie und die Archivierung vermerkt das — an der Karte darf das Archiv nicht
 * hängen.
 */
import 'server-only';

import sharp from 'sharp';

const TILE_SIZE = 256;
// Wie die Karte der App (`tiles.ts`, Subdomain `neu`): Die früheren Hosts
// maps1–maps3 antworten nicht mehr, mit ihnen fehlten drei von vier Kacheln.
export const TILE_URL = (z: number, x: number, y: number) =>
  `https://mapsneu.wien.gv.at/basemap/bmaphidpi/normal/google3857/${z}/${y}/${x}.jpeg`;

export const MAP_WIDTH = 1600;
export const MAP_HEIGHT = 1000;
const MAX_ZOOM = 18;
const MIN_ZOOM = 6;
const PADDING = 60;

export interface MapPoint {
  lat: number;
  lng: number;
  color?: string;
  label?: string;
}

/** Web-Mercator in Pixel bei Zoomstufe `z`. */
export function project(lat: number, lng: number, z: number): { x: number; y: number } {
  const scale = TILE_SIZE * 2 ** z;
  const sin = Math.sin((lat * Math.PI) / 180);
  return {
    x: ((lng + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
  };
}

/** Größte Zoomstufe, bei der alle Punkte mit Rand ins Bild passen. */
export function fitZoom(points: MapPoint[], width = MAP_WIDTH, height = MAP_HEIGHT): number {
  for (let z = MAX_ZOOM; z > MIN_ZOOM; z -= 1) {
    const px = points.map((p) => project(p.lat, p.lng, z));
    const w = Math.max(...px.map((p) => p.x)) - Math.min(...px.map((p) => p.x));
    const h = Math.max(...px.map((p) => p.y)) - Math.min(...px.map((p) => p.y));
    if (w <= width - 2 * PADDING && h <= height - 2 * PADDING) return Math.min(z, 17);
  }
  return MIN_ZOOM;
}

function escapeXml(text: string): string {
  return text.replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`);
}

export type TileFetcher = (url: string) => Promise<Buffer | undefined>;

const defaultFetcher: TileFetcher = async (url) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) return undefined;
  return Buffer.from(await res.arrayBuffer());
};

/**
 * Zeichnet die Karte als JPEG. `undefined`, wenn es keine Punkte gibt oder
 * nicht eine einzige Kachel geladen werden konnte.
 */
export async function renderStaticMap(
  points: MapPoint[],
  fetchTile: TileFetcher = defaultFetcher,
): Promise<Buffer | undefined> {
  const valid = points.filter(
    (p) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 85,
  );
  if (valid.length === 0) return undefined;

  const z = fitZoom(valid);
  const px = valid.map((p) => project(p.lat, p.lng, z));
  const centerX = (Math.max(...px.map((p) => p.x)) + Math.min(...px.map((p) => p.x))) / 2;
  const centerY = (Math.max(...px.map((p) => p.y)) + Math.min(...px.map((p) => p.y))) / 2;
  const left = centerX - MAP_WIDTH / 2;
  const top = centerY - MAP_HEIGHT / 2;

  const tiles: { x: number; y: number }[] = [];
  for (let tx = Math.floor(left / TILE_SIZE); tx * TILE_SIZE < left + MAP_WIDTH; tx += 1) {
    for (let ty = Math.floor(top / TILE_SIZE); ty * TILE_SIZE < top + MAP_HEIGHT; ty += 1) {
      tiles.push({ x: tx, y: ty });
    }
  }

  const loaded = await Promise.all(
    tiles.map(async (t) => {
      try {
        const raw = await fetchTile(TILE_URL(z, t.x, t.y));
        if (!raw) return undefined;
        // bmaphidpi liefert 512 px je Kachel (doppelte Auflösung) — aufs
        // 256er-Raster der Projektion verkleinern, das hält die Schrift scharf.
        const data: Buffer = await sharp(raw).resize(TILE_SIZE, TILE_SIZE).png().toBuffer();
        return { ...t, data };
      } catch {
        return undefined;
      }
    }),
  );
  const layers = loaded.filter((t): t is { x: number; y: number; data: Buffer } => !!t);
  if (layers.length === 0) return undefined;

  const markers = valid
    .map((p, i) => {
      const x = (px[i].x - left).toFixed(1);
      const y = (px[i].y - top).toFixed(1);
      const color = p.color ?? '#d32f2f';
      const label = p.label
        ? `<text x="${x}" y="${(px[i].y - top + 4).toFixed(1)}" font-size="11" font-family="Helvetica, Arial, sans-serif" font-weight="bold" text-anchor="middle" fill="#fff">${escapeXml(p.label)}</text>`
        : '';
      return `<circle cx="${x}" cy="${y}" r="9" fill="${color}" stroke="#fff" stroke-width="2"/>${label}`;
    })
    .join('');
  const overlay = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${MAP_WIDTH}" height="${MAP_HEIGHT}">${markers}` +
      `<text x="${MAP_WIDTH - 8}" y="${MAP_HEIGHT - 8}" font-size="12" font-family="Helvetica, Arial, sans-serif" text-anchor="end" fill="#333">Grundkarte: basemap.at</text></svg>`,
  );

  // Erst auf eine Leinwand im Kachelraster, dann den Ausschnitt heraus:
  // sharp verlangt, dass jedes Teilbild ganz auf der Leinwand liegt.
  const originX = Math.floor(left / TILE_SIZE) * TILE_SIZE;
  const originY = Math.floor(top / TILE_SIZE) * TILE_SIZE;
  const cols = Math.max(...tiles.map((t) => t.x)) - originX / TILE_SIZE + 1;
  const rows = Math.max(...tiles.map((t) => t.y)) - originY / TILE_SIZE + 1;
  const offsetX = Math.round(left - originX);
  const offsetY = Math.round(top - originY);

  const canvas = await sharp({
    create: {
      width: cols * TILE_SIZE,
      height: rows * TILE_SIZE,
      channels: 3,
      background: '#eeeeee',
    },
  })
    .composite([
      ...layers.map((t) => ({
        input: t.data,
        left: t.x * TILE_SIZE - originX,
        top: t.y * TILE_SIZE - originY,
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
