import type { LaeaBounds } from './grid';
import type { TerrainStateId } from './terrainStates';

/**
 * Typen des Kachel-Index `terrain/v1/index.json`.
 *
 * `base`, `step` und `nodataValue` stehen bewusst **im Index und nicht im
 * Code**: ein Wechsel der Höhenpräzision oder der Rasterweite ist damit eine
 * reine Neuerzeugung der Kacheln, ohne Änderung im Client.
 */

export interface TerrainAvailability {
  cols: number;
  rows: number;
  /**
   * base64, MSB-first, durchgehend gepackt (kein Zeilenpadding),
   * Zeilen von `nMin` nach `nMax`.
   */
  bits: string;
}

export type TerrainLevelId = 'detail' | 'overview';

export interface TerrainLevel {
  id: TerrainLevelId;
  /** Kantenlänge einer Zelle in m. */
  resolutionM: number;
  /** Kantenlänge eines Blocks in Pixeln. */
  blockPx: number;
  /** Kantenlänge eines Blocks in m — `resolutionM * blockPx`. */
  blockSizeM: number;
  /** Höhe des kodierten Werts 0 in m. */
  base: number;
  /** Höhenschritt je kodierter Einheit in m. */
  step: number;
  /** Kodierter Wert, der „keine Daten" bedeutet. */
  nodataValue: number;
  /** z.B. `detail/CRS3035RES1000mN{n}E{e}.png` */
  pathTemplate: string;
  bounds: LaeaBounds;
  availability: TerrainAvailability;
}

export interface TerrainSourceInfo {
  name: string;
  /** Stand der Befliegungsdaten, z.B. `20190915`. */
  epoch: string;
  license: string;
  attribution: string;
}

/**
 * Der Zuschlag, der EVRF2000-Höhen in müA (Adria) überführt — das System, in
 * dem die Pegelstände geführt werden.
 *
 * **Ein Festwert genügt nicht.** Über das Burgenland schwankt der Zuschlag
 * zwischen 0,337 m und 0,476 m, also um 13,9 cm, und zwar nicht zufällig: von
 * Süd nach Nord wächst er um 9,8 cm, von West nach Ost um 6,0 cm. Bei
 * Wassertiefen von 0,3–1 m wäre das ein erheblicher Anteil.
 *
 * Die Werte stammen aus dem amtlichen BEV-Höhen-Grid (EPSG:9275, „GHA height
 * to EVRF2000 Austria height"), nicht aus einer eigenen Regression, und sind
 * auf ein grobes Gitter neu abgetastet. Bei 5 km Abstand kostet das im Mittel
 * 1,2 mm, höchstens 31 mm (siehe docs/hoehenmodell.md).
 *
 * `Adria = EVRF2000 + offset`.
 */
export interface AdriaOffsetGrid {
  /** Südwestliche Ecke des Gitters in Grad (WGS84). */
  latMin: number;
  lonMin: number;
  latStep: number;
  lonStep: number;
  cols: number;
  rows: number;
  /**
   * Zuschlag in Millimetern, `uint8` mit Basis: `offsetMm = baseMm + wert`.
   * Zeilen von Süd nach Nord, base64.
   */
  baseMm: number;
  values: string;
  /** Kennwerte zur Anzeige und Plausibilitätsprüfung. */
  meanM: number;
  minM: number;
  maxM: number;
  sourcePoints: number;
  /**
   * Millimetres per unit of `values`, 1 if missing.
   *
   * Only ever set in `adriaOffsetWide`: a client from before this field reads
   * every grid with 1 mm and would show wrong heights without noticing.
   */
  stepMm?: number;
}

/**
 * A part of the overview level that can be downloaded for offline use.
 *
 * Neighbouring regions share the blocks on their border.
 */
export interface TerrainRegion {
  id: TerrainStateId;
  bounds: LaeaBounds;
  /** Bitmap over `bounds`, in blocks of the overview level. */
  availability: TerrainAvailability;
  /** Size of the tiles as delivered — measured, not estimated. */
  bytes: number;
}

export interface TerrainIndex {
  version: number;
  crs: 'EPSG:3035';
  heightDatum: 'EVRF2000';
  adriaOffset: AdriaOffsetGrid;
  /**
   * The offset beyond the area of `adriaOffset`.
   *
   * From the plains to the Alps the offset spans 46 cm and does not fit into
   * one byte per cell at 1 mm. Its own field instead of a coarser
   * `adriaOffset`, because installed clients do not know `stepMm`; they keep
   * reading the Burgenland grid and have no offset elsewhere, as before.
   */
  adriaOffsetWide?: AdriaOffsetGrid;
  /** Missing in an index from before the neighbouring states. */
  regions?: TerrainRegion[];
  source: TerrainSourceInfo;
  produced: string;
  levels: TerrainLevel[];
}

export const terrainLevel = (
  index: TerrainIndex,
  id: TerrainLevelId
): TerrainLevel | undefined => index.levels.find((level) => level.id === id);

/** Von fein nach grob — die Reihenfolge, in der eine Abfrage sucht. */
export const TERRAIN_LEVEL_ORDER: readonly TerrainLevelId[] = [
  'detail',
  'overview',
];
