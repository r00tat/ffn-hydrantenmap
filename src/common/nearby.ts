/** What lies around a position: distance, direction and the area to query. */
import haversine from 'haversine-distance';
import {
  ROAD_EVENT_KIND_ORDER,
  type BoundingBox,
  type LatLng,
  type RoadEventWithPath,
} from './roadEvents';
import { distanceToSegment } from './roadEventsHit';

export interface Position {
  lat: number;
  lng: number;
}

const METERS_PER_DEGREE = 111_320;
const metersPerDegreeLng = (lat: number) =>
  METERS_PER_DEGREE * Math.cos((lat * Math.PI) / 180);

/** Square around the position, `radiusM` to each side. */
export function boundsAround({ lat, lng }: Position, radiusM: number): BoundingBox {
  const dLat = radiusM / METERS_PER_DEGREE;
  const dLng = radiusM / metersPerDegreeLng(lat);
  return { south: lat - dLat, north: lat + dLat, west: lng - dLng, east: lng + dLng };
}

/** Direction from one position to another in degrees, 0 = north, clockwise. */
export function directionTo(from: Position, to: Position): number {
  const east = (to.lng - from.lng) * metersPerDegreeLng((from.lat + to.lat) / 2);
  const north = (to.lat - from.lat) * METERS_PER_DEGREE;
  return ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360;
}

/** The nearest first, with the distance in meters. */
export function nearest<T extends Position>(
  items: readonly T[],
  center: Position,
  { radiusM, limit }: { radiusM: number; limit: number },
): (T & { distance: number })[] {
  return items
    .map((item) => ({ ...item, distance: Math.round(haversine(center, item)) }))
    .filter((item) => item.distance <= radiusM)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, limit);
}

/** Distance to the closest point of a road, not only to its end points. */
export function distanceToPath(center: Position, path: readonly LatLng[]): number {
  const lngScale = metersPerDegreeLng(center.lat);
  const points = path.map(([lat, lng]) => ({
    x: (lng - center.lng) * lngScale,
    y: (lat - center.lat) * METERS_PER_DEGREE,
  }));
  if (points.length === 1) return Math.hypot(points[0].x, points[0].y);
  let distance = Infinity;
  for (let i = 1; i < points.length; i++) {
    distance = Math.min(distance, distanceToSegment({ x: 0, y: 0 }, points[i - 1], points[i]));
  }
  return distance;
}

/**
 * Traffic reports around the position, closures first, then by distance.
 * Sections of a situation with the same text appear once, the nearest one.
 */
export function nearbyRoadEvents(
  events: readonly RoadEventWithPath[],
  center: Position,
  radiusM: number,
): (RoadEventWithPath & { distance: number })[] {
  const seen = new Set<string>();
  return events
    .map((event) => ({ ...event, distance: Math.round(distanceToPath(center, event.path)) }))
    .filter((event) => event.distance <= radiusM)
    .sort(
      (a, b) =>
        ROAD_EVENT_KIND_ORDER.indexOf(a.kind) - ROAD_EVENT_KIND_ORDER.indexOf(b.kind) ||
        a.distance - b.distance,
    )
    .filter((event) => {
      const key = JSON.stringify([event.id, event.kind, event.direction, event.description]);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}
