import haversine from 'haversine-distance';

/**
 * Einsatzgebiet der eigenen Feuerwehr — entscheidet, ob ein Alarm
 * „überörtlich" ist, wenn der Alarmtext es nicht sagt
 * (docs/einteilung-vorschlag.md, „Ausrückeordnung").
 *
 * Ein gezeichnetes Polygon gilt vor dem Umkreis um das Feuerwehrhaus. Die
 * Punkte liegen als Objekte vor, weil Firestore keine Arrays in Arrays kennt.
 */
export interface ServiceArea {
  polygon?: { lat: number; lng: number }[];
  /** Umkreis um das Feuerwehrhaus in Metern, ohne Polygon. */
  radiusM?: number;
}

export interface Position {
  lat: number;
  lng: number;
}

/** Umkreis ohne Angabe: deckt einen Ort samt Siedlungsrand, nicht den Nachbarort. */
export const DEFAULT_SERVICE_RADIUS_M = 4000;
const MAX_RADIUS_M = 100_000;
/**
 * Höchstzahl der Eckpunkte. Eine Gemeindegrenze aus OSM hat ungekürzt
 * Tausende; für „liegt der Einsatz im Gebiet" genügen wenige hundert, und
 * das Gruppendokument bleibt klein.
 */
export const MAX_POLYGON_POINTS = 400;

/** Liegt der Punkt im Polygon? Strahlverfahren, für Gemeindegrößen eben genug. */
export function pointInPolygon(point: Position, polygon: readonly Position[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    const crosses =
      a.lat > point.lat !== b.lat > point.lat &&
      point.lng < ((b.lng - a.lng) * (point.lat - a.lat)) / (b.lat - a.lat) + a.lng;
    if (crosses) inside = !inside;
  }
  return inside;
}

/** Im Einsatzgebiet: im Polygon, sonst im Umkreis um das Feuerwehrhaus. */
export function isInServiceArea(
  point: Position,
  area: ServiceArea | undefined,
  station: Position,
): boolean {
  if (area?.polygon && area.polygon.length >= 3) return pointInPolygon(point, area.polygon);
  const radius = area?.radiusM ?? DEFAULT_SERVICE_RADIUS_M;
  return haversine(station, point) <= radius;
}

function validPosition(value: unknown): value is Position {
  if (typeof value !== 'object' || value === null) return false;
  const { lat, lng } = value as Record<string, unknown>;
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180
  );
}

/** Aus Firestore oder dem Browser bereinigen; ohne Angaben `undefined`. */
export function sanitizeServiceArea(value: unknown): ServiceArea | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const raw = value as Record<string, unknown>;
  const area: ServiceArea = {};
  const polygon = Array.isArray(raw.polygon)
    ? raw.polygon.filter(validPosition).map(({ lat, lng }) => ({ lat, lng }))
    : [];
  if (polygon.length) area.polygon = thinPolygon(polygon, MAX_POLYGON_POINTS);
  if (typeof raw.radiusM === 'number' && raw.radiusM > 0 && raw.radiusM <= MAX_RADIUS_M) {
    area.radiusM = Math.round(raw.radiusM);
  }
  return area.polygon || area.radiusM ? area : undefined;
}

/** Behält jeden n-ten Punkt, bis höchstens `max` übrig sind. */
export function thinPolygon<T extends Position>(points: T[], max: number): T[] {
  if (points.length <= max) return points;
  const step = Math.ceil(points.length / max);
  return points.filter((_, index) => index % step === 0);
}

/**
 * Setzt einen Punkt in die Kante ein, der er am nächsten liegt — die
 * schließende Kante vom letzten zum ersten Punkt eingeschlossen. Gerechnet
 * wird eben, die Länge mit dem Breitenkreis gestaucht; für eine Gemeinde
 * genau genug.
 */
export function insertOnNearestEdge(polygon: readonly Position[], point: Position): Position[] {
  if (polygon.length < 2) return [...polygon, point];
  const scale = Math.cos((point.lat * Math.PI) / 180);
  const xy = (p: Position) => ({ x: p.lng * scale, y: p.lat });
  const q = xy(point);
  let best = 0;
  let bestDistance = Infinity;
  for (let i = 0; i < polygon.length; i++) {
    const a = xy(polygon[i]);
    const b = xy(polygon[(i + 1) % polygon.length]);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSq = dx * dx + dy * dy;
    const t = lengthSq ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / lengthSq)) : 0;
    const distance = (a.x + t * dx - q.x) ** 2 + (a.y + t * dy - q.y) ** 2;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = i;
    }
  }
  return [...polygon.slice(0, best + 1), point, ...polygon.slice(best + 1)];
}

type Ring = number[][];

/** Fläche eines Rings in Grad², nur zum Vergleichen. */
function ringArea(ring: Ring): number {
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    sum += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1]);
  }
  return Math.abs(sum / 2);
}

/**
 * Äußerer Ring einer GeoJSON-Fläche als Eckpunkte, ohne den wiederholten
 * Schlusspunkt. Löcher fallen weg; bei einem Multipolygon (Gemeinde mit
 * Exklave) gilt der größte Teil — das Einsatzgebiet ist ein Polygon.
 */
export function outerRingFromGeoJson(geometry: unknown): Position[] | undefined {
  if (typeof geometry !== 'object' || geometry === null) return undefined;
  const { type, coordinates } = geometry as { type?: string; coordinates?: unknown };
  let rings: Ring[] = [];
  if (type === 'Polygon' && Array.isArray(coordinates)) {
    rings = [coordinates[0] as Ring];
  } else if (type === 'MultiPolygon' && Array.isArray(coordinates)) {
    rings = (coordinates as Ring[][]).map((polygon) => polygon[0]);
  }
  const ring = rings
    .filter((r) => Array.isArray(r) && r.length >= 3)
    .sort((a, b) => ringArea(b) - ringArea(a))[0];
  if (!ring) return undefined;
  const points = ring.map(([lng, lat]) => ({ lat, lng }));
  const first = points[0];
  const last = points[points.length - 1];
  if (points.length > 3 && first.lat === last.lat && first.lng === last.lng) points.pop();
  return points;
}
