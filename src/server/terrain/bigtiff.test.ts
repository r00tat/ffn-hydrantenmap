import { open, readFile } from 'node:fs/promises';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  lzwDecode,
  readBigTiffInfo,
  readBigTiffOverview,
  readTile,
  type FetchRange,
} from './bigtiff';

const dir = path.dirname(new URL(import.meta.url).pathname);
const fixturePath = path.join(dir, 'bigtiff.fixture.tif');
const metaPath = path.join(dir, 'bigtiff.fixture.json');

interface FixtureMeta {
  width: number;
  height: number;
  tileWidth: number;
  tileCols: number;
  tileCount: number;
  nodata: number;
  tiepoint: number[];
  tile: {
    index: number;
    byteLength: number;
    pixels: number;
    minHeight: number;
    maxHeight: number;
    meanHeight: number;
    firstValue: number;
  };
}

let meta: FixtureMeta;
let handle: Awaited<ReturnType<typeof open>>;
let requests = 0;

/** Range-Reader auf die Datei — der Test kommt ohne Netz aus. */
const fileRange: FetchRange = async (from, to) => {
  requests += 1;
  const length = to - from + 1;
  const buffer = Buffer.alloc(length);
  const { bytesRead } = await handle.read(buffer, 0, length, from);
  return new Uint8Array(buffer.subarray(0, bytesRead));
};

beforeAll(async () => {
  meta = JSON.parse(await readFile(metaPath, 'utf8')) as FixtureMeta;
  handle = await open(fixturePath, 'r');
});

afterAll(async () => {
  await handle.close();
});

describe('readBigTiffInfo', () => {
  it('liest Kopf und Georeferenzierung der echten BEV-Kachel', async () => {
    const info = await readBigTiffInfo(fileRange);
    expect(info.width).toBe(meta.width);
    expect(info.height).toBe(meta.height);
    expect(info.tileWidth).toBe(meta.tileWidth);
    expect(info.tileHeight).toBe(meta.tileWidth);
    expect(info.tileCols).toBe(meta.tileCols);
    expect(info.tileRows).toBe(meta.tileCols);
    expect(info.pixelSizeM).toBe(1);
    expect(info.originE).toBeCloseTo(meta.tiepoint[3], 3);
    expect(info.originN).toBeCloseTo(meta.tiepoint[4], 3);
    expect(info.nodata).toBe(meta.nodata);
    expect(info.tileOffsets).toHaveLength(meta.tileCount);
    expect(info.tileByteCounts).toHaveLength(meta.tileCount);
  });

  it('kommt mit wenigen Range-Requests aus', async () => {
    requests = 0;
    await readBigTiffInfo(fileRange);
    // Kopf plus die vier ausgelagerten Arrays — nicht die ganze Datei.
    expect(requests).toBeLessThanOrEqual(6);
  });
});

describe('readTile', () => {
  it('dekodiert die enthaltene Kachel auf die erwarteten Kennwerte', async () => {
    const info = await readBigTiffInfo(fileRange);
    const tile = await readTile(info, meta.tile.index, fileRange);
    expect(tile).toBeDefined();
    expect(tile).toHaveLength(meta.tile.pixels);

    const values = Array.from(tile as Float32Array).filter((v) => v > -9000);
    expect(values).toHaveLength(meta.tile.pixels);
    expect(Math.min(...values)).toBeCloseTo(meta.tile.minHeight, 4);
    expect(Math.max(...values)).toBeCloseTo(meta.tile.maxHeight, 4);
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    expect(mean).toBeCloseTo(meta.tile.meanHeight, 4);
    expect((tile as Float32Array)[0]).toBeCloseTo(meta.tile.firstValue, 3);
  });

  it('gibt undefined für Kacheln der Länge 0', async () => {
    const info = await readBigTiffInfo(fileRange);
    expect(await readTile(info, 0, fileRange)).toBeUndefined();
    expect(await readTile(info, meta.tileCount - 1, fileRange)).toBeUndefined();
  });

  it('gibt undefined für einen Index außerhalb des Verzeichnisses', async () => {
    const info = await readBigTiffInfo(fileRange);
    expect(await readTile(info, meta.tileCount + 10, fileRange)).toBeUndefined();
  });
});

describe('readBigTiffInfo lehnt nicht unterstützte Dateien ab', () => {
  const withBytes = (bytes: Uint8Array): FetchRange => async (from, to) => {
    const slice = bytes.subarray(from, Math.min(to + 1, bytes.length));
    const out = new Uint8Array(to - from + 1);
    out.set(slice);
    return out;
  };

  it('weist Big-Endian ab', async () => {
    const bytes = new Uint8Array(1024);
    bytes[0] = 0x4d;
    bytes[1] = 0x4d;
    await expect(readBigTiffInfo(withBytes(bytes))).rejects.toThrow(
      /little-endian/
    );
  });

  it('weist klassisches TIFF ab', async () => {
    const bytes = new Uint8Array(1024);
    bytes[0] = 0x49;
    bytes[1] = 0x49;
    bytes[2] = 42; // Version 42 = klassisch
    await expect(readBigTiffInfo(withBytes(bytes))).rejects.toThrow(
      /Version 43/
    );
  });
});

describe('readBigTiffOverview', () => {
  const SHORT = 3;
  const DOUBLE = 12;
  const LONG8 = 16;

  /**
   * A BigTIFF with the full image and its overviews, as chained IFDs. Every
   * image is a single tile whose directory entry carries its width, so the
   * test can tell which one was read.
   */
  const pyramid = (widths: number[]): Uint8Array => {
    const bytes = new Uint8Array(70_000);
    const view = new DataView(bytes.buffer);
    bytes[0] = 0x49;
    bytes[1] = 0x49;
    view.setUint16(2, 43, true);
    view.setUint16(4, 8, true);
    view.setBigUint64(8, BigInt(1000), true);

    // Pixel scale and tiepoint of the full image, outside the IFD.
    [1, 1, 0].forEach((v, i) => view.setFloat64(200 + i * 8, v, true));
    [0, 0, 0, 4_799_999.5, 2_800_000.5, 0].forEach((v, i) =>
      view.setFloat64(300 + i * 8, v, true)
    );

    widths.forEach((width, level) => {
      const at = 1000 + level * 1000;
      const tags: [number, number, number, number][] = [
        [256, SHORT, 1, width],
        [257, SHORT, 1, width],
        [258, SHORT, 1, 32],
        [259, SHORT, 1, 5],
        [277, SHORT, 1, 1],
        [322, SHORT, 1, 128],
        [323, SHORT, 1, 128],
        [324, LONG8, 1, width],
        [325, LONG8, 1, 1],
        [339, SHORT, 1, 3],
      ];
      if (level === 0) {
        tags.push([33550, DOUBLE, 3, 200], [33922, DOUBLE, 6, 300]);
      }
      view.setBigUint64(at, BigInt(tags.length), true);
      tags.forEach(([tag, type, count, value], i) => {
        const entry = at + 8 + i * 20;
        view.setUint16(entry, tag, true);
        view.setUint16(entry + 2, type, true);
        view.setBigUint64(entry + 4, BigInt(count), true);
        view.setBigUint64(entry + 12, BigInt(value), true);
      });
      view.setBigUint64(
        at + 8 + tags.length * 20,
        BigInt(level + 1 < widths.length ? at + 1000 : 0),
        true
      );
    });
    return bytes;
  };

  const open = async (widths: number[]) => {
    const bytes = pyramid(widths);
    const fetchRange: FetchRange = async (from, to) =>
      bytes.slice(from, to + 1);
    return { fetchRange, base: await readBigTiffInfo(fetchRange) };
  };

  it('finds the image with the wanted factor', async () => {
    const { fetchRange, base } = await open([1001, 501, 251]);
    const overview = await readBigTiffOverview(fetchRange, base, 4);
    expect(overview.width).toBe(251);
    expect(overview.tileWidth).toBe(128);
    expect(Number(overview.tileOffsets[0])).toBe(251);
  });

  it('takes the pixel size from the factor, not from the raster widths', async () => {
    const { fetchRange, base } = await open([1001, 501]);
    const overview = await readBigTiffOverview(fetchRange, base, 2);
    // 1001 / 501 would be 1.998: a shift of one metre at the far edge.
    expect(overview.pixelSizeM).toBe(2);
    expect(overview.originE).toBe(base.originE);
    expect(overview.originN).toBe(base.originN);
  });

  it('fails when the file has no such overview', async () => {
    const { fetchRange, base } = await open([1001, 501]);
    await expect(readBigTiffOverview(fetchRange, base, 8)).rejects.toThrow(
      /Faktor 8/
    );
  });
});

describe('lzwDecode', () => {
  it('überschreitet die erwartete Länge nicht', () => {
    // Zufällige Bytes ergeben irgendeine Folge, aber nie mehr als `expected`.
    const noise = new Uint8Array(512);
    for (let i = 0; i < noise.length; i += 1) noise[i] = (i * 37) % 256;
    expect(lzwDecode(noise, 64)).toHaveLength(64);
  });

  it('bricht bei zu kurzem Eingang ab statt zu überlaufen', () => {
    expect(lzwDecode(Uint8Array.of(0x80), 16)).toHaveLength(16);
    expect(lzwDecode(new Uint8Array(0), 16)).toHaveLength(16);
  });

  it('dekodiert echte Kacheldaten deterministisch', async () => {
    const info = await readBigTiffInfo(fileRange);
    const first = await readTile(info, meta.tile.index, fileRange);
    const second = await readTile(info, meta.tile.index, fileRange);
    expect(Array.from(first as Float32Array).slice(0, 32)).toEqual(
      Array.from(second as Float32Array).slice(0, 32)
    );
  });
});
