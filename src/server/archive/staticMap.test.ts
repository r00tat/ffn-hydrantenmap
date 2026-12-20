import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import sharp from 'sharp';
import { fitZoom, MAP_HEIGHT, MAP_WIDTH, renderStaticMap } from './staticMap';

const tile = () =>
  sharp({ create: { width: 512, height: 512, channels: 3, background: '#88aa88' } })
    .png()
    .toBuffer();

describe('renderStaticMap', () => {
  it('zeichnet die Karte aus Kacheln in fester Größe', async () => {
    const fetchTile = vi.fn(async (url: string) => (url ? tile() : undefined));
    const jpeg = await renderStaticMap(
      [
        { lat: 47.95, lng: 16.84 },
        { lat: 47.951, lng: 16.845, color: '#1565c0' },
      ],
      fetchTile,
    );
    expect(jpeg).toBeDefined();
    const meta = await sharp(jpeg!).metadata();
    expect([meta.width, meta.height]).toEqual([MAP_WIDTH, MAP_HEIGHT]);
    expect(fetchTile.mock.calls[0][0]).toMatch(
      /basemap\/bmaphidpi\/normal\/google3857\/\d+\/\d+\/\d+\.jpeg$/,
    );
    // Alle Kacheln vom selben Host wie in der App; maps1–maps3 antworten nicht mehr
    for (const [url] of fetchTile.mock.calls) {
      expect(new URL(url).host).toBe('mapsneu.wien.gv.at');
    }
  });

  it('liefert nichts ohne Punkte oder ohne eine einzige Kachel', async () => {
    expect(await renderStaticMap([], async () => tile())).toBeUndefined();
    expect(
      await renderStaticMap([{ lat: 47.9, lng: 16.8 }], async () => undefined),
    ).toBeUndefined();
  });

  it('wählt eine kleinere Zoomstufe für weit verstreute Punkte', () => {
    const near = fitZoom([
      { lat: 47.9, lng: 16.8 },
      { lat: 47.901, lng: 16.801 },
    ]);
    const far = fitZoom([
      { lat: 47.9, lng: 16.8 },
      { lat: 48.2, lng: 16.4 },
    ]);
    expect(far).toBeLessThan(near);
  });
});
