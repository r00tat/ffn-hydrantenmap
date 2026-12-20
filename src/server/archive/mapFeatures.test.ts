import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { LOCATION_STATUS_COLORS, type FirecallItem } from '../../components/firebase/firestore';
import { mapFeatures } from './mapFeatures';

const items = (...list: Record<string, unknown>[]) =>
  ({ items: list as unknown as FirecallItem[], locations: [] }) as never;

describe('mapFeatures', () => {
  it('Leitung mit Verlauf und Kreisen an Anfang und Ende', () => {
    const features = mapFeatures(
      items({
        type: 'connection',
        name: 'B-Leitung',
        color: '#ff0000',
        positions: JSON.stringify([
          [47.9, 16.8],
          [47.91, 16.81],
          [47.92, 16.82],
        ]),
      }),
    );
    expect(features[0]).toMatchObject({ kind: 'line', color: '#ff0000', opacity: 1 });
    expect((features[0] as { positions: unknown[] }).positions).toHaveLength(3);
    // Kreis nur am ersten und letzten Punkt
    expect(features.filter((f) => f.kind === 'icon')).toHaveLength(2);
  });

  it('nimmt den gespeicherten Straßenverlauf, wenn er zu den Punkten gehört', () => {
    const positions = [
      [47.9, 16.8],
      [47.92, 16.82],
    ];
    const [line] = mapFeatures(
      items({
        type: 'line',
        name: 'Weg',
        positions: JSON.stringify(positions),
        streetRouting: 'true',
        routedFor: `walk:${JSON.stringify(positions)}`,
        routedPositions: JSON.stringify([
          [47.9, 16.8],
          [47.905, 16.81],
          [47.92, 16.82],
        ]),
      }),
    );
    expect(line).toMatchObject({ kind: 'line', color: 'green' });
    expect((line as { positions: unknown[] }).positions).toHaveLength(3);
  });

  it('Fläche mit Füllung nach Deckkraft, Kreis mit Radius', () => {
    const [area, circle] = mapFeatures(
      items(
        {
          type: 'area',
          name: 'Sperrzone',
          opacity: 30,
          positions: JSON.stringify([
            [47.9, 16.8],
            [47.91, 16.8],
            [47.91, 16.81],
          ]),
        },
        { type: 'circle', name: 'Radius', lat: 47.9, lng: 16.8, radius: 100, fill: 'true' },
      ),
    );
    expect(area).toMatchObject({ kind: 'polygon', color: 'blue', fillOpacity: 0.3 });
    expect(circle).toMatchObject({ kind: 'circle', radius: 100, fill: true });
  });

  it('Zeichnung Strich für Strich, gelöschte und Tagebuch-Elemente gar nicht', () => {
    const features = mapFeatures(
      items(
        {
          type: 'drawing',
          name: 'Skizze',
          strokes: [{ color: '#00ff00', width: 5, order: 1, points: [[47.9, 16.8], [47.91, 16.81]] }],
        },
        { type: 'marker', name: 'weg', lat: 47.9, lng: 16.8, deleted: true },
        { type: 'diary', name: 'Eintrag', lat: 47.9, lng: 16.8 },
      ),
    );
    expect(features).toEqual([
      expect.objectContaining({ kind: 'line', color: '#00ff00', weight: 5 }),
    ]);
  });

  it('Fahrzeuge und Einsatzorte mit ihrem Symbol', () => {
    const features = mapFeatures({
      items: [{ type: 'vehicle', name: 'TLFA', lat: 47.9, lng: 16.8 }] as unknown as FirecallItem[],
      locations: [{ name: 'Ort', status: 'erledigt', lat: 47.91, lng: 16.81 }] as never,
    } as never);
    expect(features[0]).toMatchObject({ kind: 'icon', icon: { size: [45, 20] } });
    expect(decodeURIComponent((features[1] as { icon: { url: string } }).icon.url)).toContain(
      LOCATION_STATUS_COLORS.erledigt,
    );
  });
});
