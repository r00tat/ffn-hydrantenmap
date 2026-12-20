import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import sharp from 'sharp';
import { MAP_ICONS, type MapIconSpec } from '../../common/mapIcons';
import {
  defaultIconLoader,
  fitZoom,
  MAP_HEIGHT,
  MAP_WIDTH,
  renderStaticMap,
  safeColor,
  type MapFeature,
} from './staticMap';

const tile = () =>
  sharp({ create: { width: 512, height: 512, channels: 3, background: '#ffffff' } })
    .png()
    .toBuffer();

/** Farbe eines Bildpunkts im fertigen JPEG. */
async function pixel(jpeg: Buffer, x: number, y: number) {
  const { data, info } = await sharp(jpeg).raw().toBuffer({ resolveWithObject: true });
  const i = (Math.round(y) * info.width + Math.round(x)) * info.channels;
  return [data[i], data[i + 1], data[i + 2]];
}

const marker = MAP_ICONS.marker as MapIconSpec;

describe('renderStaticMap', () => {
  it('zeichnet die Karte aus Kacheln in fester Größe', async () => {
    const fetchTile = vi.fn(async (_url: string) => tile());
    const jpeg = await renderStaticMap(
      [{ kind: 'icon', lat: 47.95, lng: 16.84, icon: marker }],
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

  it('zeichnet Flächen in ihrer Farbe', async () => {
    const area: MapFeature = {
      kind: 'polygon',
      positions: [
        [47.95, 16.84],
        [47.95, 16.85],
        [47.945, 16.85],
        [47.945, 16.84],
      ],
      color: '#ff0000',
      opacity: 1,
      fillOpacity: 1,
    };
    const jpeg = (await renderStaticMap([area], async () => tile()))!;
    // Die Bildmitte liegt mitten in der Fläche
    const [r, g, b] = await pixel(jpeg, MAP_WIDTH / 2, MAP_HEIGHT / 2);
    expect(r).toBeGreaterThan(200);
    expect(g).toBeLessThan(60);
    expect(b).toBeLessThan(60);
  });

  it('setzt Symbole mit ihrem Anker auf die Position', async () => {
    const loadIcon = vi.fn(async (_url: string) =>
      sharp({ create: { width: 10, height: 10, channels: 3, background: '#0000ff' } })
        .png()
        .toBuffer(),
    );
    const icon: MapIconSpec = { url: '/icons/test.png', size: [20, 20], anchor: [10, 10] };
    const jpeg = (await renderStaticMap(
      [{ kind: 'icon', lat: 47.95, lng: 16.84, icon }],
      async () => tile(),
      loadIcon,
    ))!;
    expect(loadIcon).toHaveBeenCalledWith('/icons/test.png');
    const [r, , b] = await pixel(jpeg, MAP_WIDTH / 2, MAP_HEIGHT / 2);
    expect(b).toBeGreaterThan(200);
    expect(r).toBeLessThan(60);
  });

  it('liefert nichts ohne Merkmale oder ohne eine einzige Kachel', async () => {
    expect(await renderStaticMap([], async () => tile())).toBeUndefined();
    expect(
      await renderStaticMap(
        [{ kind: 'icon', lat: 47.9, lng: 16.8, icon: marker }],
        async () => undefined,
      ),
    ).toBeUndefined();
  });

  it('wählt eine kleinere Zoomstufe für weit verstreute Punkte', () => {
    const near = fitZoom([
      [47.9, 16.8],
      [47.901, 16.801],
    ]);
    const far = fitZoom([
      [47.9, 16.8],
      [48.2, 16.4],
    ]);
    expect(far).toBeLessThan(near);
  });
});

describe('safeColor', () => {
  it('lässt nur Farbangaben ins SVG', () => {
    expect(safeColor('#ff0000', 'blue')).toBe('#ff0000');
    expect(safeColor('green', 'blue')).toBe('green');
    expect(safeColor('rgba(1, 2, 3, 0.5)', 'blue')).toBe('rgba(1, 2, 3, 0.5)');
    expect(safeColor('red" onload="x', 'blue')).toBe('blue');
    expect(safeColor(undefined, 'blue')).toBe('blue');
  });
});

describe('defaultIconLoader', () => {
  it('liest Symbole aus public/ und data:-URLs, aber nichts außerhalb', async () => {
    expect((await defaultIconLoader('/icons/marker.svg'))?.toString()).toContain('<svg');
    expect(
      (await defaultIconLoader('data:image/svg+xml,%3Csvg%3E%3C%2Fsvg%3E'))?.toString(),
    ).toBe('<svg></svg>');
    expect(await defaultIconLoader('/../package.json')).toBeUndefined();
    expect(await defaultIconLoader('http://example.com/x.png')).toBeUndefined();
  });
});
