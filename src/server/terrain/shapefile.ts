/**
 * Just enough ESRI shapefile for the BEV administrative boundaries.
 *
 * Only shape type 5 (Polygon) and only the geometry: one file holds exactly
 * one state, so no attribute is needed to tell them apart. Anything else is
 * rejected instead of half supported — a silently skipped polygon would be a
 * hole in the elevation model.
 */

const FILE_CODE = 9994;
const HEADER_BYTES = 100;
const SHAPE_NULL = 0;
const SHAPE_POLYGON = 5;
/** Shape type, bounding box, number of parts, number of points. */
const POLYGON_HEADER_BYTES = 44;

/** A ring as `[x, y]` pairs in the coordinate system of the file. */
export type ShapeRing = [number, number][];

/** All rings of all polygons in a `.shp` file, outer and inner alike. */
export function readPolygonRings(bytes: Uint8Array): ShapeRing[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < HEADER_BYTES || view.getInt32(0) !== FILE_CODE) {
    throw new Error('Shapefile: unbekannter Dateikopf');
  }

  const rings: ShapeRing[] = [];
  let at = HEADER_BYTES;
  while (at + 8 <= bytes.byteLength) {
    // Record header: number and content length in 16-bit words, big-endian.
    const contentBytes = view.getInt32(at + 4) * 2;
    const start = at + 8;
    if (contentBytes < 4 || start + contentBytes > bytes.byteLength) {
      throw new Error('Shapefile: abgeschnittener Datensatz');
    }
    const type = view.getInt32(start, true);
    if (type === SHAPE_POLYGON) {
      const partCount = view.getInt32(start + 36, true);
      const pointCount = view.getInt32(start + 40, true);
      const partsAt = start + POLYGON_HEADER_BYTES;
      const pointsAt = partsAt + partCount * 4;
      for (let part = 0; part < partCount; part += 1) {
        const from = view.getInt32(partsAt + part * 4, true);
        const to =
          part + 1 < partCount
            ? view.getInt32(partsAt + (part + 1) * 4, true)
            : pointCount;
        const ring: ShapeRing = [];
        for (let point = from; point < to; point += 1) {
          ring.push([
            view.getFloat64(pointsAt + point * 16, true),
            view.getFloat64(pointsAt + point * 16 + 8, true),
          ]);
        }
        rings.push(ring);
      }
    } else if (type !== SHAPE_NULL) {
      throw new Error(`Shapefile: Formtyp ${type} wird nicht unterstützt`);
    }
    at = start + contentBytes;
  }
  return rings;
}
