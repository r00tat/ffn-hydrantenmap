import { describe, expect, it } from 'vitest';
import { boundsAround, directionTo, distanceToPath, nearest, nearbyRoadEvents } from './nearby';
import type { RoadEventWithPath } from './roadEvents';

const center = { lat: 47.95, lng: 16.84 };
const event = (key: string, kind: string, lat: number, more: object = {}) =>
  ({ key, id: key, kind, path: [[lat, 16.7], [lat, 17]], ...more }) as RoadEventWithPath;

describe('nearby', () => {
  it('covers the radius in both directions', () => {
    const box = boundsAround(center, 10_000);
    expect((box.north - center.lat) * 111_320).toBeCloseTo(10_000);
    expect(box.east - center.lng).toBeGreaterThan(box.north - center.lat);
  });

  it('knows the direction', () => {
    expect(directionTo(center, { lat: 48, lng: 16.84 })).toBeCloseTo(0);
    expect(directionTo(center, { lat: 47.95, lng: 16.9 })).toBeCloseTo(90);
    expect(directionTo(center, { lat: 47.95, lng: 16.8 })).toBeCloseTo(270);
  });

  it('sorts by distance and drops what is too far away', () => {
    const items = [
      { id: 'far', lat: 48.5, lng: 16.84 },
      { id: 'b', lat: 47.96, lng: 16.84 },
      { id: 'a', lat: 47.951, lng: 16.84 },
    ];
    expect(nearest(items, center, { radiusM: 5000, limit: 5 }).map((i) => i.id)).toEqual(['a', 'b']);
    expect(nearest(items, center, { radiusM: 5000, limit: 1 })).toHaveLength(1);
  });

  it('measures to the road between its points', () => {
    expect(distanceToPath(center, [[47.95, 16.7], [47.95, 17]])).toBeCloseTo(0);
    expect(distanceToPath(center, [[47.96, 16.84]])).toBeCloseTo(1113, -1);
    expect(distanceToPath(center, [])).toBe(Infinity);
  });

  it('lists closures first and a situation with the same text once', () => {
    const events = [
      event('work', 'restriction', 47.95),
      event('closed', 'closure', 47.97),
      event('closed-2', 'closure', 47.98, { id: 'closed' }),
      event('other', 'closure', 47.99, { id: 'closed', description: 'Abfahrt gesperrt' }),
      event('far', 'closure', 48.4),
    ];
    expect(nearbyRoadEvents(events, center, 10_000).map((e) => e.key)).toEqual([
      'closed',
      'other',
      'work',
    ]);
  });
});
