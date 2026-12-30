import {
  mkdir,
  readdir,
  readFile,
  rename,
  stat,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { NODATA_ENCODED } from '../../common/terrain/encoding';
import {
  terrainBlockPath,
  terrainBucket,
  TERRAIN_INDEX_PATH,
  TERRAIN_PREFIX,
} from '../../common/terrain/terrainPaths';
import {
  bevSourceTile,
  bevSourceTileName,
  blockId,
  parseBlockId,
  type BlockRef,
} from '../../common/terrain/grid';
import type {
  AdriaOffsetGrid,
  TerrainIndex,
  TerrainLevelId,
} from '../../common/terrain/terrainIndexTypes';
import { bevFetchRange, bevTileInfo, bevTransfer } from './bevSource';
import {
  buildBlock,
  buildResampledBlock,
  memoTileReader,
  type TileReader,
} from './blockBuilder';
import type { BigTiffInfo } from './bigtiff';
import { blockIdBounds, sortBlocks } from './blockCoverage';
import {
  parseImportArgs,
  selectBlocks,
  type ImportOptions,
} from './importPlan';
import { writeTerrainPng } from './pngWriter';
import { blocksPerState } from './stateBoundaries';
import { buildIndex, buildRegions } from './terrainIndex';
import { blocksToUpload, runPooled } from './uploadPlan';
import {
  blockSizeM,
  LEVEL_SPECS,
  levelSpec,
  type LevelSpec,
} from './terrainLevels';

/**
 * Erzeugt die Terrain-Kacheln des Höhenmodells aus dem BEV-ALS-DGM.
 *
 * Wiederaufnehmbar: bereits erzeugte Kacheln werden übersprungen, ebenso
 * bereits übertragene. Beide Stufen entstehen unabhängig voneinander direkt
 * aus der Quelle, die Übersicht aus dem 2-m-Bild derselben Dateien.
 *
 * Die Optionen stehen in `importPlan.ts`, die Befehle je Ausbaustufe in
 * docs/hoehenmodell.md.
 */

/**
 * Gleichzeitige Uploads.
 *
 * Nacheinander übertragen kostet je Kachel eine volle Rundreise; bei tausenden
 * Kacheln ist das der Unterschied zwischen Minuten und einer Stunde.
 */
const UPLOAD_PARALLEL = 8;

const rawPath = (cacheDir: string, block: BlockRef) =>
  path.join(cacheDir, 'raw', `${blockId(block)}.f32`);

const outPath = (cacheDir: string, spec: LevelSpec, block: BlockRef) =>
  path.join(cacheDir, 'out', spec.dir, `${blockId(block)}.png`);

const exists = async (file: string): Promise<boolean> => {
  try {
    await stat(file);
    return true;
  } catch {
    return false;
  }
};

/**
 * Ein roher Block aus dem Cache, oder `undefined`.
 *
 * Die Länge wird geprüft: ein Abbruch mitten im Schreiben hinterlässt eine
 * abgeschnittene Datei, und die läge sonst als stiller Datenfehler in der
 * Kachel — halbe Zeilen, verschobenes Gelände, kein Fehler nirgends. Eine
 * unbrauchbare Datei wird neu geladen statt gelesen.
 */
async function readRawBlock(
  file: string,
  pixels: number
): Promise<Float32Array | undefined> {
  if (!(await exists(file))) return undefined;
  const bytes = await readFile(file);
  if (bytes.byteLength !== pixels * 4) {
    console.warn(
      `${file}: ${bytes.byteLength} statt ${pixels * 4} Byte — wird verworfen`
    );
    return undefined;
  }
  return new Float32Array(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
  );
}

/**
 * Decoded source tiles kept for the neighbouring blocks.
 *
 * Blocks are built row by row within one source file. A row of 50 blocks reads
 * about five rows of 196 tiles, and the next one needs the last of them again.
 * 1,200 tiles of the 1 m image are 315 MB.
 */
const SHARED_TILES = 1200;

/** The source image for a level, reopened only when the 50 km file changes. */
function sourceReader(cacheDir: string, spec: LevelSpec) {
  let current:
    | { name: string; info: BigTiffInfo; readTileAt: TileReader }
    | undefined;
  return async (block: BlockRef) => {
    // Both block grids are aligned to the 50 km grid of the files, so a block
    // always lies in exactly one of them.
    const name = bevSourceTileName(bevSourceTile(block));
    if (current?.name !== name) {
      const info = await bevTileInfo(name, cacheDir, spec.sourceFactor);
      current = {
        name,
        info,
        readTileAt: memoTileReader(info, bevFetchRange(name), SHARED_TILES),
      };
    }
    return current;
  };
}

/** By source file, then row by row — the order `SHARED_TILES` relies on. */
function inSourceOrder(blocks: readonly BlockRef[]): BlockRef[] {
  const files = new Map<string, BlockRef[]>();
  for (const block of blocks) {
    const name = blockId(bevSourceTile(block));
    const list = files.get(name);
    if (list) list.push(block);
    else files.set(name, [block]);
  }
  return [...files.values()].flatMap(sortBlocks);
}

/** The heights of a block, from the raw cache or fresh from the source. */
async function blockHeights(
  block: BlockRef,
  spec: LevelSpec,
  options: ImportOptions,
  source: ReturnType<typeof sourceReader>
): Promise<Float32Array> {
  if (spec.id === 'overview') {
    const { info, readTileAt } = await source(block);
    return buildResampledBlock({
      block,
      info,
      readTileAt,
      resolutionM: spec.resolutionM,
    });
  }

  const file = rawPath(options.cacheDir, block);
  const cached = await readRawBlock(file, spec.blockPx * spec.blockPx);
  if (cached) return cached;

  const { info, readTileAt } = await source(block);
  const heights = await buildBlock({
    block,
    info,
    readTileAt,
    resolutionM: spec.resolutionM,
  });
  if (options.keepRaw) {
    await mkdir(path.dirname(file), { recursive: true });
    // Über `.tmp` und `rename`: ein Abbruch mitten im Schreiben hinterließe
    // sonst eine halbe Datei, die beim nächsten Lauf als fertig gilt.
    await writeFile(`${file}.tmp`, Buffer.from(heights.buffer));
    await rename(`${file}.tmp`, file);
  }
  return heights;
}

/** Build the tiles of a level that do not exist yet. */
async function buildLevel(
  spec: LevelSpec,
  blocks: readonly BlockRef[],
  options: ImportOptions
): Promise<void> {
  const present = new Set(await blocksOf(options.cacheDir, spec));
  const missing = inSourceOrder(
    blocks.filter((block) => !present.has(blockId(block)))
  ).slice(0, options.limit);
  console.log(
    `${spec.id}: ${blocks.length} Blöcke gewählt, ${missing.length} zu bauen`
  );

  await mkdir(path.join(options.cacheDir, 'out', spec.dir), {
    recursive: true,
  });
  const source = sourceReader(options.cacheDir, spec);
  const started = Date.now();
  let done = 0;
  let empty = 0;

  for (const block of missing) {
    const heights = await blockHeights(block, spec, options, source);
    if (heights.every((value) => Number.isNaN(value))) {
      // Ein Block ohne einen einzigen Messwert wird nicht ausgeliefert: er
      // würde Platz kosten und nichts beantworten.
      empty += 1;
    } else {
      await writeTerrainPng(
        heights,
        spec.blockPx,
        { ...spec, nodataValue: NODATA_ENCODED },
        outPath(options.cacheDir, spec, block)
      );
    }
    done += 1;
    if (done % 25 === 0) {
      const perBlockS = (Date.now() - started) / 1000 / done;
      const restMin = Math.round(((missing.length - done) * perBlockS) / 60);
      console.log(
        `${spec.id}: ${done}/${missing.length} Blöcke, ` +
          `${perBlockS.toFixed(2)} s je Block, noch rund ${restMin} min`
      );
    }
  }

  console.log(
    `${spec.id}: ${done - empty} Kacheln geschrieben` +
      (empty > 0 ? `, ${empty} ohne Höhendaten übergangen` : '') +
      ` (${((Date.now() - started) / 1000).toFixed(0)} s)`
  );
}

/**
 * Das Versatzgitter EVRF2000 → müA aus `npm run terrainCalibrate`.
 *
 * Ohne die Datei bricht der Import ab, statt einen Festwert zu erfinden: über
 * das Burgenland schwankt der Zuschlag um 13,9 cm, bis in die Alpen um 46 cm, und ein geratener Skalar
 * würde im Wasserstandsmodell später als Messwert gelesen.
 */
async function readCalibration(
  cacheDir: string,
  name: string
): Promise<AdriaOffsetGrid> {
  const file = path.join(cacheDir, name);
  try {
    return JSON.parse(await readFile(file, 'utf8')) as AdriaOffsetGrid;
  } catch {
    throw new Error(
      `${file} fehlt. Erst \`npm run terrainCalibrate\` laufen lassen — ` +
        'das Versatzgitter EVRF2000 → müA kommt aus dem amtlichen ' +
        'BEV-Höhen-Grid und wird nicht geraten.'
    );
  }
}

/**
 * Kacheln und Index in den Speicher.
 *
 * `levels` beschränkt die **Kacheln** auf die gewählte Stufe, der Index geht
 * immer vollständig hoch — er beschreibt ohnehin, was im Cache liegt. Damit
 * ist ein Rollout in Etappen möglich: erst die Übersichtsstufe hoch, damit die
 * Karte landesweit etwas zeigt, die Detailstufe danach.
 */
async function upload(
  cacheDir: string,
  index: TerrainIndex,
  levels: ImportOptions['level'],
  reupload: boolean
): Promise<void> {
  // Erst hier importiert, damit ein Lauf mit `--no-upload` ohne Anmeldedaten
  // funktioniert.
  const { getApps, initializeApp } = await import('firebase-admin/app');
  const { getStorage } = await import('firebase-admin/storage');
  if (getApps().length === 0) initializeApp();

  const projectId =
    process.env.GOOGLE_CLOUD_PROJECT ??
    process.env.GCLOUD_PROJECT ??
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!projectId) {
    throw new Error(
      'Projekt-ID unbekannt: GOOGLE_CLOUD_PROJECT oder NEXT_PUBLIC_FIREBASE_PROJECT_ID setzen'
    );
  }
  const bucketName = `${projectId}.appspot.com`;

  // Gegenprobe gegen die Client-Konfiguration, wenn sie in der Umgebung
  // liegt: Der Client bildet den Bucket aus `NEXT_PUBLIC_FIREBASE_APIKEY`
  // (siehe `terrainBucket`). Ein Upload in einen anderen Bucket fällt sonst
  // erst nach Stunden auf — und dann als 404 auf jeder Kachel.
  const clientBucket = terrainBucket();
  if (clientBucket && clientBucket !== bucketName) {
    throw new Error(
      `Bucket ${bucketName} (aus Projekt ${projectId}), der Client liest aber ` +
        `${clientBucket} aus NEXT_PUBLIC_FIREBASE_APIKEY. Einer von beiden ist falsch.`
    );
  }

  const bucket = getStorage().bucket(bucketName);

  for (const level of index.levels) {
    if (levels !== 'all' && level.id !== levels) {
      console.log(`upload: Stufe ${level.id} übersprungen (--level ${levels})`);
      continue;
    }
    // Bewusst über `pathTemplate` der Stufe und nicht selbst gebaut: der
    // Client liest denselben Wert aus dem Index. Zwei Formeln würden erst
    // nach dem Rollout auffallen, und dann als 404 auf jeder Kachel.
    const destinationOf = (block: string): string => {
      const ref = parseBlockId(block);
      if (!ref) throw new Error(`Unlesbarer Blockname: ${block}`);
      return terrainBlockPath(level, ref);
    };

    // Einmal auflisten statt je Kachel nachfragen: tausende Einzelabfragen
    // kosteten mehr als der Upload selbst.
    const prefix = `${TERRAIN_PREFIX}/${level.pathTemplate.split('/')[0]}/`;
    const [remoteFiles] = await bucket.getFiles({ prefix });
    const remote = new Set(remoteFiles.map((file) => file.name));

    const plan = blocksToUpload(
      await blocksOf(cacheDir, levelSpec(level.id)),
      remote,
      destinationOf,
      reupload
    );
    if (plan.skipped > 0) {
      console.log(
        `upload: Stufe ${level.id} — ${plan.skipped} Kacheln liegen schon im Speicher`
      );
    }

    let done = 0;
    await runPooled(plan.upload, UPLOAD_PARALLEL, async (block) => {
      await bucket.upload(path.join(cacheDir, 'out', levelSpec(level.id).dir, `${block}.png`), {
        destination: destinationOf(block),
        metadata: {
          contentType: 'image/png',
          // Der Pfad ist versioniert, die Inhalte sind damit unveränderlich.
          cacheControl: 'public, max-age=31536000, immutable',
        },
      });
      done += 1;
      if (done % 100 === 0) {
        console.log(`upload: ${level.id} ${done}/${plan.upload.length}`);
      }
    });
    console.log(
      `upload: Stufe ${level.id} übertragen (${plan.upload.length} Kacheln)`
    );
  }

  await bucket.file(TERRAIN_INDEX_PATH).save(
    JSON.stringify(index),
    {
      metadata: {
        contentType: 'application/json',
        // Der Index ändert sich innerhalb einer Version, wenn Kacheln
        // nachwachsen — deshalb kurz.
        cacheControl: 'public, max-age=300',
      },
    }
  );
  console.log('upload: index.json übertragen');
}

/** Names of the tiles a level has in the cache. */
async function blocksOf(cacheDir: string, spec: LevelSpec): Promise<string[]> {
  try {
    const files = await readdir(path.join(cacheDir, 'out', spec.dir));
    return files
      .filter((file) => file.endsWith('.png'))
      .map((file) => file.replace(/\.png$/, ''));
  } catch {
    return [];
  }
}

/** The index of the last run, whose regions stay valid. */
async function previousIndex(file: string): Promise<TerrainIndex | undefined> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as TerrainIndex;
  } catch {
    return undefined;
  }
}

async function main(): Promise<void> {
  const options = parseImportArgs(process.argv.slice(2));
  const { cacheDir } = options;
  console.log(
    `Höhenmodell-Import, Cache ${cacheDir}, Stufe ${options.level}, ` +
      `Länder ${options.states.join(', ')}; Detail in ` +
      `${options.detailStates.join(', ') || 'keinem Land'}` +
      (options.detailStripKm > 0
        ? ` und ${options.detailStripKm} km darum herum`
        : '')
  );

  const states = await blocksPerState(options.states, cacheDir);
  const detail = levelSpec('detail');
  const overview = levelSpec('overview');
  const selection = selectBlocks(states, options, blockSizeM(overview));
  for (const [state, blocks] of states) {
    console.log(`  ${state}: berührt ${blocks.length} Detailblöcke`);
  }

  if (options.plan) {
    for (const spec of LEVEL_SPECS) {
      const present = new Set(await blocksOf(cacheDir, spec));
      const blocks = selection[spec.id];
      const missing = blocks.filter((block) => !present.has(blockId(block)));
      console.log(
        `${spec.id}: ${blocks.length} Blöcke gewählt, ${missing.length} zu bauen`
      );
    }
    return;
  }

  // Before the long part, not after it: without the grids there is no index.
  const calibration = await readCalibration(
    cacheDir,
    'terrain-calibration.json'
  );
  const beyondBurgenland = options.states.some(
    (state) => state !== 'burgenland'
  );
  const indexFile = path.join(cacheDir, 'out', 'index.json');
  const previous = await previousIndex(indexFile);
  const wide = beyondBurgenland
    ? await readCalibration(cacheDir, 'terrain-calibration-wide.json')
    : previous?.adriaOffsetWide;

  if (options.blocksFile) {
    const named = new Set(
      (await readFile(options.blocksFile, 'utf8')).split(/\s+/)
    );
    const only = (block: BlockRef) => named.has(blockId(block));
    selection.detail = selection.detail.filter(only);
    selection.overview = selection.overview.filter(only);
  }

  for (const spec of LEVEL_SPECS) {
    if (options.level !== 'all' && options.level !== spec.id) continue;
    await buildLevel(spec, selection[spec.id], options);
  }
  console.log(
    `vom BEV geladen: ${bevTransfer.requests} Anfragen, ` +
      `${(bevTransfer.bytes / 1e6).toFixed(1)} MB`
  );

  // Aus dem Ausgabeverzeichnis, nicht aus der Auswahl dieses Laufs: der Index
  // muss beschreiben, was vorliegt. Siehe `buildIndex`.
  const present = {
    detail: await blocksOf(cacheDir, detail),
    overview: await blocksOf(cacheDir, overview),
  };
  const boundsOf = (id: TerrainLevelId, spec: LevelSpec) =>
    blockIdBounds(present[id], blockSizeM(spec)) ??
    blockIdBounds(selection[id].map(blockId), blockSizeM(spec)) ??
    // No detail at all: a grid without cells.
    { eMin: 0, eMax: 0, nMin: 0, nMax: 0 };

  const overviewBytes = new Map<string, number>();
  for (const id of present.overview) {
    const file = path.join(cacheDir, 'out', overview.dir, `${id}.png`);
    overviewBytes.set(id, (await stat(file)).size);
  }

  const index = buildIndex(
    { detail: boundsOf('detail', detail), overview: boundsOf('overview', overview) },
    present,
    calibration,
    new Date().toISOString(),
    {
      ...(wide ? { adriaOffsetWide: wide } : {}),
      regions: buildRegions(
        // The unfiltered selection: `--blocks` limits what is built, not which
        // state a block belongs to.
        selection.regions,
        overviewBytes,
        previous?.regions
      ),
    }
  );

  await mkdir(path.dirname(indexFile), { recursive: true });
  await writeFile(indexFile, JSON.stringify(index, null, 2));
  console.log(`index.json geschrieben: ${indexFile}`);

  if (options.upload) {
    await upload(cacheDir, index, options.level, options.reupload);
  } else console.log('Upload übersprungen (--no-upload)');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
