import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SERVICE_RADIUS_M,
  insertOnNearestEdge,
  outerRingFromGeoJson,
  thinPolygon,
  isInServiceArea,
  pointInPolygon,
  sanitizeServiceArea,
} from './serviceArea';

const station = { lat: 47.9484, lng: 16.8484 };
// Ein Rechteck um das Feuerwehrhaus, etwa 2 km × 2 km.
const square = [
  { lat: 47.94, lng: 16.835 },
  { lat: 47.94, lng: 16.862 },
  { lat: 47.958, lng: 16.862 },
  { lat: 47.958, lng: 16.835 },
];

describe('pointInPolygon', () => {
  it('erkennt Punkte innen und außen', () => {
    expect(pointInPolygon(station, square)).toBe(true);
    expect(pointInPolygon({ lat: 47.93, lng: 16.85 }, square)).toBe(false);
    expect(pointInPolygon({ lat: 47.95, lng: 16.87 }, square)).toBe(false);
  });
});

describe('isInServiceArea', () => {
  it('nimmt das Polygon, wenn eines gezeichnet ist', () => {
    // 1,5 km östlich: im Umkreis, aber außerhalb des Polygons.
    const east = { lat: 47.9484, lng: 16.8685 };
    expect(isInServiceArea(east, { polygon: square }, station)).toBe(false);
    expect(isInServiceArea(east, {}, station)).toBe(true);
  });

  it('fällt ohne Polygon auf den Umkreis um das Feuerwehrhaus zurück', () => {
    // Rund 5 km entfernt, etwa im Nachbarort.
    const weiden = { lat: 47.915, lng: 16.89 };
    expect(isInServiceArea(weiden, undefined, station)).toBe(false);
    expect(isInServiceArea(weiden, { radiusM: 8000 }, station)).toBe(true);
    expect(DEFAULT_SERVICE_RADIUS_M).toBe(4000);
  });

  it('ignoriert ein Polygon mit weniger als drei Punkten', () => {
    expect(isInServiceArea(station, { polygon: square.slice(0, 2) }, station)).toBe(true);
  });
});

describe('sanitizeServiceArea', () => {
  it('behält gültige Punkte und einen sinnvollen Umkreis', () => {
    expect(
      sanitizeServiceArea({
        polygon: [...square, { lat: 'x', lng: 1 }, { lat: 91, lng: 0 }],
        radiusM: 2500.4,
      }),
    ).toEqual({ polygon: square, radiusM: 2500 });
  });

  it('liefert ohne Angaben nichts', () => {
    expect(sanitizeServiceArea(undefined)).toBeUndefined();
    expect(sanitizeServiceArea({ polygon: [], radiusM: 0 })).toBeUndefined();
  });
});

describe('insertOnNearestEdge', () => {
  const square = [
    { lat: 0, lng: 0 },
    { lat: 0, lng: 1 },
    { lat: 1, lng: 1 },
    { lat: 1, lng: 0 },
  ];

  it('setzt den Punkt in die nächste Kante ein', () => {
    const result = insertOnNearestEdge(square, { lat: 0.01, lng: 0.5 });
    expect(result).toHaveLength(5);
    expect(result[1]).toEqual({ lat: 0.01, lng: 0.5 });
    expect(result[2]).toEqual({ lat: 0, lng: 1 });
  });

  it('kennt die schließende Kante vom letzten zum ersten Punkt', () => {
    const result = insertOnNearestEdge(square, { lat: 0.5, lng: 0.01 });
    expect(result).toHaveLength(5);
    expect(result[4]).toEqual({ lat: 0.5, lng: 0.01 });
  });

  it('hängt mit weniger als zwei Punkten an', () => {
    expect(insertOnNearestEdge([{ lat: 0, lng: 0 }], { lat: 1, lng: 1 })).toEqual([
      { lat: 0, lng: 0 },
      { lat: 1, lng: 1 },
    ]);
  });
});

describe('outerRingFromGeoJson', () => {
  it('liest den äußeren Ring eines Polygons ohne den Schlusspunkt', () => {
    expect(
      outerRingFromGeoJson({
        type: 'Polygon',
        coordinates: [
          [
            [16.8, 47.9],
            [16.9, 47.9],
            [16.9, 48],
            [16.8, 47.9],
          ],
          [
            [16.85, 47.95],
            [16.86, 47.95],
            [16.86, 47.96],
          ],
        ],
      }),
    ).toEqual([
      { lat: 47.9, lng: 16.8 },
      { lat: 47.9, lng: 16.9 },
      { lat: 48, lng: 16.9 },
    ]);
  });

  it('nimmt bei einem Multipolygon den größten Teil', () => {
    const ring = outerRingFromGeoJson({
      type: 'MultiPolygon',
      coordinates: [
        [
          [
            [0, 0],
            [0.1, 0],
            [0.1, 0.1],
            [0, 0],
          ],
        ],
        [
          [
            [1, 1],
            [2, 1],
            [2, 2],
            [1, 2],
            [1, 1],
          ],
        ],
      ],
    });
    expect(ring).toHaveLength(4);
    expect(ring?.[0]).toEqual({ lat: 1, lng: 1 });
  });

  it('liefert ohne Fläche undefined', () => {
    expect(outerRingFromGeoJson({ type: 'Point', coordinates: [16.8, 47.9] })).toBeUndefined();
    expect(outerRingFromGeoJson(undefined)).toBeUndefined();
  });
});

describe('thinPolygon', () => {
  it('dünnt auf die Höchstzahl aus und behält den ersten Punkt', () => {
    const points = Array.from({ length: 1000 }, (_, i) => ({ lat: i / 1000, lng: 0 }));
    const thinned = thinPolygon(points, 100);
    expect(thinned.length).toBeLessThanOrEqual(100);
    expect(thinned[0]).toEqual(points[0]);
  });

  it('lässt kleine Polygone unverändert', () => {
    const points = [
      { lat: 0, lng: 0 },
      { lat: 0, lng: 1 },
      { lat: 1, lng: 1 },
    ];
    expect(thinPolygon(points, 100)).toBe(points);
  });
});
