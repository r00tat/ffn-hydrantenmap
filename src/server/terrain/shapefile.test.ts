import { describe, expect, it } from 'vitest';
import { readPolygonRings, type ShapeRing } from './shapefile';

/** A `.shp` file with one record per polygon. */
function shapefile(polygons: ShapeRing[][], type = 5): Uint8Array {
  const records = polygons.map((rings) => {
    const points = rings.flat();
    const content = new DataView(
      new ArrayBuffer(44 + rings.length * 4 + points.length * 16)
    );
    content.setInt32(0, type, true);
    content.setInt32(36, rings.length, true);
    content.setInt32(40, points.length, true);
    let offset = 0;
    rings.forEach((ring, i) => {
      content.setInt32(44 + i * 4, offset, true);
      offset += ring.length;
    });
    points.forEach(([x, y], i) => {
      const at = 44 + rings.length * 4 + i * 16;
      content.setFloat64(at, x, true);
      content.setFloat64(at + 8, y, true);
    });
    return new Uint8Array(content.buffer);
  });

  const total = records.reduce((sum, record) => sum + 8 + record.length, 100);
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  view.setInt32(0, 9994);
  let at = 100;
  records.forEach((record, i) => {
    view.setInt32(at, i + 1);
    view.setInt32(at + 4, record.length / 2);
    out.set(record, at + 8);
    at += 8 + record.length;
  });
  return out;
}

const square: ShapeRing = [
  [0, 0],
  [0, 10],
  [10, 10],
  [10, 0],
  [0, 0],
];
const hole: ShapeRing = [
  [2, 2],
  [4, 2],
  [4, 4],
  [2, 2],
];

describe('readPolygonRings', () => {
  it('reads every ring of every record', () => {
    expect(readPolygonRings(shapefile([[square, hole], [square]]))).toEqual([
      square,
      hole,
      square,
    ]);
  });

  it('reads from a view into a larger buffer, as unzipping yields it', () => {
    const file = shapefile([[square]]);
    const padded = new Uint8Array(file.length + 7);
    padded.set(file, 7);
    expect(readPolygonRings(padded.subarray(7))).toEqual([square]);
  });

  it('rejects other shape types instead of skipping them', () => {
    expect(() => readPolygonRings(shapefile([[square]], 15))).toThrow(
      /Formtyp 15/
    );
  });

  it('rejects a truncated file', () => {
    const file = shapefile([[square]]);
    expect(() => readPolygonRings(file.subarray(0, file.length - 8))).toThrow(
      /abgeschnitten/
    );
  });

  it('rejects anything that is not a shapefile', () => {
    expect(() => readPolygonRings(new Uint8Array(200))).toThrow(/Dateikopf/);
  });
});
