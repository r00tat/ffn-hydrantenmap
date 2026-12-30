import { describe, expect, it } from 'vitest';
import { laeaToWgs84 } from './projection';
import { wgs84ToLaea } from './projection';
import { encodeAvailability } from './availability';
import { BlockStore } from './blockStore';
import { encodedToRgb, encodeHeight, NODATA_ENCODED } from './encoding';
import type { TerrainIndex, TerrainLevel } from './terrainIndexTypes';
import { harnessOrigin, terrainHarness } from './terrainTestHarness';
import {
  buildBestMosaic,
  buildMosaic,
  chooseContourLevel,
  laeaHull,
  MAX_CONTOUR_CELLS,
} from './terrainMosaic';
import type { TerrainBoundsLatLng } from './terrainTypes';

const BLOCK_PX = 4;
const GRID = 5; // 5 × 5 Blöcke, also 20 m × 20 m

/**
 * Höhe = Abstand von der Westkante in m. Damit ist jede Spalte für sich
 * prüfbar — und die Werte bleiben in der 24-Bit-Kodierung, die bei 0,1 m
 * Schrittweite bei rund 1,6 Mio. m endet. Der rohe LAEA-Ostwert liegt bei
 * 4,7 Mio. und käme als nodata zurück.
 */
const harness = (exists?: (col: number, row: number) => boolean) =>
  terrainHarness({
    blockPx: BLOCK_PX,
    grid: GRID,
    height: (col) => col - harnessOrigin(BLOCK_PX).e0,
    exists,
  });

/** Lat/Lon-Rechteck, das ein LAEA-Fenster umschließt. */
const boundsFor = (
  eMin: number,
  eMax: number,
  nMin: number,
  nMax: number
): TerrainBoundsLatLng => {
  const corners = [
    laeaToWgs84({ e: eMin, n: nMin }),
    laeaToWgs84({ e: eMin, n: nMax }),
    laeaToWgs84({ e: eMax, n: nMin }),
    laeaToWgs84({ e: eMax, n: nMax }),
  ];
  return {
    south: Math.min(...corners.map((c) => c[0])),
    north: Math.max(...corners.map((c) => c[0])),
    west: Math.min(...corners.map((c) => c[1])),
    east: Math.max(...corners.map((c) => c[1])),
  };
};

describe('laeaHull', () => {
  it('umschließt Ecken und Kantenmitten', () => {
    const { e0, n0 } = harness();
    const window20m = boundsFor(e0 + 2, e0 + 18, n0 + 2, n0 + 18);
    const hull = laeaHull(window20m);
    for (const position of [
      [window20m.south, window20m.west],
      [window20m.north, window20m.east],
      [window20m.south, (window20m.west + window20m.east) / 2],
      [(window20m.south + window20m.north) / 2, window20m.east],
    ] as [number, number][]) {
      const point = wgs84ToLaea(position);
      expect(point.e).toBeGreaterThanOrEqual(hull.eMin);
      expect(point.e).toBeLessThanOrEqual(hull.eMax);
      expect(point.n).toBeGreaterThanOrEqual(hull.nMin);
      expect(point.n).toBeLessThanOrEqual(hull.nMax);
    }
  });
});

describe('chooseContourLevel', () => {
  /** Derselbe Index, um eine Übersichtsstufe mit 10 m Raster erweitert. */
  const withOverview = (): TerrainIndex => {
    const { index, level } = harness();
    index.levels.push({
      ...level,
      id: 'overview',
      resolutionM: 10,
      blockSizeM: 40,
      pathTemplate: 'overview/CRS3035RES40mN{n}E{e}.png',
    });
    return index;
  };

  it('nimmt die Detailstufe für einen kleinen Ausschnitt', () => {
    const { e0, n0 } = harness();
    const window20m = boundsFor(e0 + 2, e0 + 18, n0 + 2, n0 + 18);
    expect(chooseContourLevel(withOverview(), laeaHull(window20m))?.id).toBe(
      'detail'
    );
  });

  it('weicht auf die Übersicht aus, wenn die Detailstufe das Budget sprengt', () => {
    const { e0, n0 } = harness();
    // 5 km Kantenlänge sind in 1 m Raster 25 Mio. Zellen, in 10 m 250.000.
    const hull = { eMin: e0, eMax: e0 + 5000, nMin: n0, nMax: n0 + 5000 };
    expect(chooseContourLevel(withOverview(), hull)?.id).toBe('overview');
  });

  it('gibt undefined, wenn auch die gröbste Stufe zu groß wäre', () => {
    const { e0, n0 } = harness();
    const side = Math.sqrt(MAX_CONTOUR_CELLS) * 10 * 2;
    const hull = { eMin: e0, eMax: e0 + side, nMin: n0, nMax: n0 + side };
    expect(chooseContourLevel(withOverview(), hull)).toBeUndefined();
  });
});

describe('buildMosaic', () => {
  it('setzt die Blöcke zu einem durchgehenden Gitter zusammen', async () => {
    const { store, level, e0, n0 } = harness();
    const hull = { eMin: e0 + 2, eMax: e0 + 18, nMin: n0 + 2, nMax: n0 + 18 };
    const mosaic = await buildMosaic(store, level, hull);

    expect(mosaic).toBeDefined();
    expect(mosaic!.cols).toBe(17);
    expect(mosaic!.rows).toBe(17);
    expect(mosaic!.colMin).toBe(e0 + 2);
    // Spalte 0 liegt auf `e0 + 2`, Spalte 16 auf `e0 + 18`. Über die
    // Blockgrenze bei `e0 + 4` hinweg muss die Höhe durchlaufen.
    expect(mosaic!.values[0]).toBeCloseTo(2, 1);
    expect(mosaic!.values[16]).toBeCloseTo(18, 1);
    expect(mosaic!.values[16 * 17]).toBeCloseTo(2, 1);
  });

  it('lässt fehlende Blöcke als NaN stehen', async () => {
    // Die östlichste Blockspalte steht nicht im Index.
    const { store, level, e0, n0 } = harness((col) => col < GRID - 1);
    const hull = { eMin: e0 + 2, eMax: e0 + 18, nMin: n0 + 2, nMax: n0 + 18 };
    const mosaic = await buildMosaic(store, level, hull);

    expect(mosaic).toBeDefined();
    // Spalte 0 liegt im vorhandenen Teil, Spalte 16 (`e0 + 18`) im fehlenden.
    expect(Number.isNaN(mosaic!.values[0])).toBe(false);
    expect(Number.isNaN(mosaic!.values[16])).toBe(true);
  });
});

describe('buildBestMosaic', () => {
  const PX = 20;
  /** Detail blocks of 20 m, overview blocks of 200 m, both 20 × 20 pixels. */
  const { e0, n0 } = harnessOrigin(200);
  const east = (e: number) => 100 + (e - e0) * 0.5;

  const makeLevel = (
    id: 'detail' | 'overview',
    resolutionM: number,
    exists: (col: number, row: number) => boolean
  ): TerrainLevel => {
    const blockSizeM = PX * resolutionM;
    // Overview one block beyond on every side, like the real level.
    const margin = id === 'overview' ? blockSizeM : 0;
    const bounds = {
      eMin: e0 - margin,
      eMax: e0 + 200 + margin,
      nMin: n0 - margin,
      nMax: n0 + 200 + margin,
    };
    const count = (200 + 2 * margin) / blockSizeM;
    return {
      id,
      resolutionM,
      blockPx: PX,
      blockSizeM,
      base: 0,
      step: 0.1,
      nodataValue: NODATA_ENCODED,
      pathTemplate: `${id}/CRS3035RES${blockSizeM}mN{n}E{e}.png`,
      bounds,
      availability: encodeAvailability(count, count, exists),
    };
  };

  /** Both levels show the same slope; the overview sits 1 m higher. */
  const setup = (options: {
    detail: (col: number, row: number) => boolean;
    overview?: boolean;
    failing?: 'detail';
  }) => {
    const levels = [
      makeLevel('detail', 1, options.detail),
      makeLevel('overview', 10, () => options.overview ?? true),
    ];
    const { index: template } = harness();
    const index: TerrainIndex = { ...template, levels };
    const store = new BlockStore({
      bucket: 'test',
      fetch: async (url) => {
        const path = decodeURIComponent(url);
        if (path.includes('index.json')) {
          return { ok: true, json: async () => index } as unknown as Response;
        }
        if (options.failing && path.includes(options.failing)) {
          return { ok: false, status: 503 } as unknown as Response;
        }
        const e = Number(/E(\d+)\.png/.exec(path)?.[1]);
        const res = path.includes('overview') ? 10 : 1;
        return {
          ok: true,
          blob: async () => ({ e, res }) as unknown as Blob,
        } as unknown as Response;
      },
      decode: async (blob) => {
        const { e, res } = blob as unknown as { e: number; res: number };
        const data = new Uint8ClampedArray(PX * PX * 4);
        for (let i = 0; i < PX * PX; i += 1) {
          const height = east(e + (i % PX) * res) + (res === 10 ? 1 : 0);
          data.set(encodedToRgb(encodeHeight(height, levels[0])), i * 4);
        }
        return { data, width: PX, height: PX };
      },
    });
    return { store, index };
  };
  const hull = {
    eMin: e0 + 50,
    eMax: e0 + 150,
    nMin: n0 + 50,
    nMax: n0 + 150,
  };

  it('stays with the detail level where it covers the view', async () => {
    const { store, index } = setup({ detail: () => true });
    const mosaic = await buildBestMosaic(store, index, hull);
    expect(mosaic?.level.id).toBe('detail');
    expect(mosaic?.source.id).toBe('detail');
    expect(mosaic?.values[0]).toBeCloseTo(east(e0 + 50), 1);
  });

  it('takes the overview where there is no detail at all', async () => {
    // A state with the overview only, seen close up.
    const { store, index } = setup({ detail: () => false });
    const mosaic = await buildBestMosaic(store, index, hull);
    expect(mosaic?.level.id).toBe('overview');
    expect(mosaic?.values[0]).toBeCloseTo(east(e0 + 50) + 1, 1);
  });

  it('fills the far side of the border from the overview', async () => {
    const { store, index } = setup({ detail: (col) => col < 5 });
    const mosaic = await buildBestMosaic(store, index, hull);
    expect(mosaic?.level.id).toBe('detail');
    // The legend must not claim 1 m for a view that is half 10 m.
    expect(mosaic?.source.id).toBe('overview');
    expect(mosaic?.values[0]).toBeCloseTo(east(e0 + 50), 1);
    expect(mosaic?.values[100]).toBeCloseTo(east(e0 + 150) + 1, 1);
    expect(mosaic?.values.some((value) => Number.isNaN(value))).toBe(false);
  });

  it('falls back to the overview when detail tiles cannot be loaded', async () => {
    const { store, index } = setup({ detail: () => true, failing: 'detail' });
    const mosaic = await buildBestMosaic(store, index, hull);
    expect(mosaic?.level.id).toBe('overview');
  });

  it('keeps gaps nobody has data for', async () => {
    const { store, index } = setup({
      detail: (col) => col < 5,
      overview: false,
    });
    const mosaic = await buildBestMosaic(store, index, hull);
    expect(mosaic?.source.id).toBe('detail');
    expect(Number.isNaN(mosaic?.values[100] ?? 0)).toBe(true);
  });

  it('is undefined outside the model', async () => {
    const { store, index } = setup({
      detail: () => false,
      overview: false,
    });
    expect(await buildBestMosaic(store, index, hull)).toBeUndefined();
  });
});
