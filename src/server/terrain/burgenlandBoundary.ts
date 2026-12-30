import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { wgs84ToLaea } from '../../common/terrain/projection';

/**
 * Die Landesgrenze des Burgenlands für die Blockauswahl.
 *
 * Ohne Verschneidung wäre das Ergebnis fast dreimal so groß: die Bounding-Box
 * des Burgenlands umfasst 10.850 km², das Land selbst 3.965 km². Welche Blöcke
 * die Flächen berühren, rechnet `blockCoverage.ts`; die übrigen Bundesländer
 * stehen in `stateBoundaries.ts`.
 *
 * Quelle sind die Gemeindepolygone des ArcGIS-Servers des Landes — derselbe
 * Dienst, aus dem die Karte schon ihre WMS-Layer bezieht. Das erspart den
 * 51,8-MB-Download der BEV-Verwaltungsgrenzen **und** einen Shapefile-Parser,
 * und dieselbe Abfrage liefert die Gemeindeliste, die die Kalibrierung braucht.
 *
 * Namensnennung: „Land Burgenland (CC BY 4.0)".
 */

export const GEMEINDEN_URL =
  'https://gisenterprise.bgld.gv.at/arcgis/rest/services/public/ESRI_Webmap/MapServer/6/query';

/** Der Dienst antwortet mit `exceededTransferLimit`, es muss geblättert werden. */
const PAGE_SIZE = 100;

export interface Gemeinde {
  name: string;
  gkz: string;
  bezirk: string;
  /** Ringe in EPSG:3035. */
  rings: { e: number; n: number }[][];
}

interface GeoJsonFeature {
  properties?: { GEMNAME?: string; GKZ_C?: string; BEZNAME?: string };
  geometry?: {
    type: string;
    coordinates: number[][][] | number[][][][];
  };
}

const ringsOf = (feature: GeoJsonFeature): { e: number; n: number }[][] => {
  const geometry = feature.geometry;
  if (!geometry) return [];
  const polygons =
    geometry.type === 'MultiPolygon'
      ? (geometry.coordinates as number[][][][])
      : [geometry.coordinates as number[][][]];
  return polygons.flatMap((polygon) =>
    polygon.map((ring) =>
      ring.map(([lng, lat]) => wgs84ToLaea([lat, lng]))
    )
  );
};

async function fetchGemeinden(): Promise<Gemeinde[]> {
  const gemeinden: Gemeinde[] = [];
  let offset = 0;

  for (;;) {
    const params = new URLSearchParams({
      where: '1=1',
      outFields: 'GEMNAME,GKZ_C,BEZNAME',
      returnGeometry: 'true',
      f: 'geojson',
      outSR: '4326',
      resultOffset: String(offset),
      resultRecordCount: String(PAGE_SIZE),
    });
    const response = await fetch(`${GEMEINDEN_URL}?${params}`);
    if (!response.ok) {
      throw new Error(`${GEMEINDEN_URL}: HTTP ${response.status}`);
    }
    const body = (await response.json()) as {
      features?: GeoJsonFeature[];
      exceededTransferLimit?: boolean;
      properties?: { exceededTransferLimit?: boolean };
    };
    const features = body.features ?? [];
    for (const feature of features) {
      gemeinden.push({
        name: feature.properties?.GEMNAME ?? '',
        gkz: feature.properties?.GKZ_C ?? '',
        bezirk: feature.properties?.BEZNAME ?? '',
        rings: ringsOf(feature),
      });
    }

    const more =
      body.exceededTransferLimit ??
      body.properties?.exceededTransferLimit ??
      false;
    if (!more || features.length === 0) break;
    offset += features.length;
  }

  return gemeinden;
}

/** Gemeindegrenzen, einmalig im Cache-Ordner abgelegt. */
export async function burgenlandGemeinden(
  cacheDir: string
): Promise<Gemeinde[]> {
  const file = path.join(cacheDir, 'burgenland-gemeinden.json');
  try {
    return JSON.parse(await readFile(file, 'utf8')) as Gemeinde[];
  } catch {
    const gemeinden = await fetchGemeinden();
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify(gemeinden));
    return gemeinden;
  }
}
