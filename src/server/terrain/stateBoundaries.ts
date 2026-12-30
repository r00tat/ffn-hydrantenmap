import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { unzipSync } from 'fflate';
import {
  blockId,
  parseBlockId,
  type BlockRef,
} from '../../common/terrain/grid';
import { TERRAIN_STATES, type TerrainStateId } from '../../common/terrain/terrainStates';
import { EPSG_DEFINITIONS, proj4 } from '../../common/wgs-convert';
import { blocksTouchingRings } from './blockCoverage';
import { burgenlandGemeinden } from './burgenlandBoundary';
import { readPolygonRings } from './shapefile';

/**
 * The area of each state, as a list of 1 km blocks.
 *
 * Burgenland keeps its municipality polygons from the state's own GIS: the
 * 4,385 blocks delivered so far were chosen with them. The other states come
 * from the **BEV administrative boundaries (VGD)**, one shapefile per state.
 *
 * Licence CC BY 4.0, attribution "Datenquelle: Bundesamt für Eich- und
 * Vermessungswesen (BEV)" — the same as for the elevation data, so the
 * attribution the app already shows covers both. The polygons are used as a
 * mask only and are not delivered to any client.
 *
 * The file for all of Austria would be 1:250,000 and generalised; along a
 * border drawn half a kilometre off, blocks would be missing.
 */
export const VGD_EDITION = { folder: '20261001', date: '20261002' };
export const VGD_BASE_URL = `https://data.bev.gv.at/download/Verwaltungsgrenzen/shp/${VGD_EDITION.folder}`;

/** File name part of a state in the BEV download. */
const VGD_NAMES: Record<Exclude<TerrainStateId, 'burgenland'>, string> = {
  niederoesterreich: 'Niederoesterreich',
  wien: 'Wien',
  steiermark: 'Steiermark',
};

const DETAIL_BLOCK_M = 1000;

async function vgdBlocks(
  state: Exclude<TerrainStateId, 'burgenland'>
): Promise<BlockRef[]> {
  const url = `${VGD_BASE_URL}/VGD_${VGD_NAMES[state]}_${VGD_EDITION.date}.zip`;
  console.log(`lade ${url}`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  const entries = unzipSync(new Uint8Array(await response.arrayBuffer()), {
    filter: (entry) => entry.name.toLowerCase().endsWith('.shp'),
  });
  const shapes = Object.values(entries);
  if (shapes.length !== 1) {
    throw new Error(`${url}: ${shapes.length} .shp-Dateien statt einer`);
  }

  const toLaea = proj4(
    EPSG_DEFINITIONS['EPSG:31287'],
    EPSG_DEFINITIONS['EPSG:3035']
  );
  return blocksTouchingRings(
    readPolygonRings(shapes[0]).map((ring) =>
      ring.map((point) => {
        const [e, n] = toLaea.forward(point);
        return { e, n };
      })
    ),
    DETAIL_BLOCK_M
  );
}

/**
 * The 1 km blocks a state touches.
 *
 * Cached as block names: they are what the import needs, and a hundredth of
 * the size of the polygons they were derived from.
 */
export async function stateBlocks(
  state: TerrainStateId,
  cacheDir: string
): Promise<BlockRef[]> {
  if (state === 'burgenland') {
    const gemeinden = await burgenlandGemeinden(cacheDir);
    return blocksTouchingRings(
      gemeinden.flatMap((gemeinde) => gemeinde.rings),
      DETAIL_BLOCK_M
    );
  }

  const file = path.join(
    cacheDir,
    'states',
    `${state}-${VGD_EDITION.date}.json`
  );
  try {
    const ids = JSON.parse(await readFile(file, 'utf8')) as string[];
    return ids.map((id) => {
      const block = parseBlockId(id);
      if (!block) throw new Error(`Unlesbarer Blockname: ${id}`);
      return block;
    });
  } catch {
    const blocks = await vgdBlocks(state);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(`${file}.tmp`, JSON.stringify(blocks.map(blockId)));
    await rename(`${file}.tmp`, file);
    return blocks;
  }
}

/** The blocks of several states. */
export async function blocksPerState(
  states: readonly TerrainStateId[],
  cacheDir: string
): Promise<Map<TerrainStateId, BlockRef[]>> {
  const blocks = new Map<TerrainStateId, BlockRef[]>();
  for (const state of TERRAIN_STATES) {
    if (states.includes(state)) {
      blocks.set(state, await stateBlocks(state, cacheDir));
    }
  }
  return blocks;
}
