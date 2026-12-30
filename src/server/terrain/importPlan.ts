import {
  isTerrainState,
  TERRAIN_STATES,
  type TerrainStateId,
} from '../../common/terrain/terrainStates';
import type { BlockRef } from '../../common/terrain/grid';
import { blocksWithin, parentBlocks, unionBlocks } from './blockCoverage';

/**
 * What an import builds: options and block selection.
 *
 * Its own file so both can be tested; `terrainImport.ts` starts `main()` when
 * loaded.
 */

export interface ImportOptions {
  cacheDir: string;
  level: 'detail' | 'overview' | 'all';
  /** States that get the 10 m level. */
  states: TerrainStateId[];
  /** States that additionally get the 1 m level everywhere. */
  detailStates: TerrainStateId[];
  /**
   * 1 m level in the other `states` as well, up to this distance from
   * `detailStates`. 0 = none.
   */
  detailStripKm: number;
  /** Blocks to build per level; existing ones do not count. */
  limit: number;
  /** Only the blocks named in this file (one per line) — for samples. */
  blocksFile?: string;
  /** Only count, neither download elevation data nor write anything. */
  plan: boolean;
  /** Keep the decoded 1 m heights, 4 MB per block. */
  keepRaw: boolean;
  upload: boolean;
  /** Auch Kacheln übertragen, die im Speicher schon liegen. */
  reupload: boolean;
}

const parseStates = (option: string, value: string): TerrainStateId[] => {
  if (value === 'all') return [...TERRAIN_STATES];
  if (value === 'none') return [];
  return value.split(',').map((name) => {
    if (!isTerrainState(name)) {
      throw new Error(
        `${option}: unbekanntes Bundesland „${name}", möglich sind ` +
          `${TERRAIN_STATES.join(', ')}, all oder none`
      );
    }
    return name;
  });
};

const parseNumber = (option: string, value: string): number => {
  const parsed = Number(value);
  if (value.trim() === '' || !Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`${option}: „${value}" ist keine Zahl ab 0`);
  }
  return parsed;
};

export function parseImportArgs(argv: readonly string[]): ImportOptions {
  const options: ImportOptions = {
    cacheDir: '.terrain-cache',
    level: 'all',
    states: ['burgenland'],
    detailStates: ['burgenland'],
    detailStripKm: 0,
    limit: Number.POSITIVE_INFINITY,
    plan: false,
    keepRaw: false,
    upload: true,
    reupload: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const value = (): string => {
      i += 1;
      const next = argv[i];
      if (next === undefined || next.startsWith('--')) {
        throw new Error(`${arg}: Wert fehlt`);
      }
      return next;
    };
    if (arg === '--cache') options.cacheDir = value();
    else if (arg === '--level') {
      const level = value();
      if (level !== 'detail' && level !== 'overview' && level !== 'all') {
        throw new Error(`--level: detail, overview oder all, nicht „${level}"`);
      }
      options.level = level;
    } else if (arg === '--states') options.states = parseStates(arg, value());
    else if (arg === '--detail-states') {
      options.detailStates = parseStates(arg, value());
    } else if (arg === '--detail-strip-km') {
      options.detailStripKm = parseNumber(arg, value());
    } else if (arg === '--limit') options.limit = parseNumber(arg, value());
    else if (arg === '--blocks') options.blocksFile = value();
    else if (arg === '--plan') options.plan = true;
    else if (arg === '--keep-raw') options.keepRaw = true;
    else if (arg === '--no-upload') options.upload = false;
    else if (arg === '--upload') options.upload = true;
    else if (arg === '--reupload') options.reupload = true;
    else throw new Error(`Unbekannte Option: ${arg}`);
  }

  // Detail without an overview below it would leave the map empty as soon as
  // someone zooms out.
  const without = options.detailStates.filter(
    (state) => !options.states.includes(state)
  );
  if (without.length > 0) {
    throw new Error(
      `--detail-states: ${without.join(', ')} fehlt in --states`
    );
  }
  if (options.detailStripKm > 0 && options.detailStates.length === 0) {
    throw new Error('--detail-strip-km braucht mindestens ein --detail-states');
  }
  return options;
}

export interface BlockSelection {
  detail: BlockRef[];
  overview: BlockRef[];
  /** Overview blocks per state, for the choice in the offline package. */
  regions: { id: TerrainStateId; overview: BlockRef[] }[];
}

/** The blocks to build, from the 1 km blocks of each selected state. */
export function selectBlocks(
  blocksPerState: ReadonlyMap<TerrainStateId, BlockRef[]>,
  options: Pick<ImportOptions, 'detailStates' | 'detailStripKm'>,
  overviewSizeM: number
): BlockSelection {
  const all = unionBlocks([...blocksPerState.values()]);
  const home = unionBlocks(
    options.detailStates.map((state) => blocksPerState.get(state) ?? [])
  );
  return {
    detail:
      options.detailStripKm > 0
        ? blocksWithin(home, all, options.detailStripKm * 1000)
        : home,
    overview: parentBlocks(all, overviewSizeM),
    regions: [...blocksPerState].map(([id, blocks]) => ({
      id,
      overview: parentBlocks(blocks, overviewSizeM),
    })),
  };
}
