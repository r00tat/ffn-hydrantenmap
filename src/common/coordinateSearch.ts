import { parseCoordinatePair, type CoordinatePair } from './coordinates';
import { parseBmn, parseMgrs, parseShortUtm } from './coordinates-grid';

/**
 * Koordinaten in einem Suchfeld erkennen, in das sonst Adressen kommen.
 *
 * Anders als die Felder am Element weiß die Suche nicht, welche Schreibweise
 * gemeint ist, und muss eine Adresse als solche durchlassen. Hintergrund:
 * docs/koordinaten.md, „Suche auf der Karte".
 */

/** Grob Österreich mit Nachbarschaft; die Bereiche überschneiden sich nicht. */
const REGION = { lat: [45, 50], lng: [8, 19] } as const;

function inRegion({ lat, lng }: CoordinatePair): boolean {
  return (
    lat >= REGION.lat[0] && lat <= REGION.lat[1] && lng >= REGION.lng[0] && lng <= REGION.lng[1]
  );
}

/** Rechts- und Hochwert haben mindestens sechs Stellen, Hausnummern nicht. */
const BMN_VALUES = /\d{6}(?:[.,]\d+)? +(?:H ?)?\d{6}/i;

/**
 * Gitterwerte auf „Zahl Leerzeichen Zahl" bringen: ohne das Wort UTM/MGRS (Garmin
 * schreibt es vor den Hochwert) und ohne Trennzeichen zwischen den Werten.
 */
function tidyGrid(input: string): string {
  return input
    .replace(/\b(?:UTM|MGRS|UTMREF)\b:?/gi, ' ')
    .replace(/(\d{3,}) ?[,;/] ?(?=\d{3,})/g, '$1 ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Grob genug für den Vergleich zweier Lesarten. */
function distance2(a: CoordinatePair, b: CoordinatePair): number {
  const dLng = (a.lng - b.lng) * Math.cos((b.lat * Math.PI) / 180);
  return (a.lat - b.lat) ** 2 + dLng ** 2;
}

/**
 * UTM, MGRS oder Bundesmeldenetz. Sechs plus sechs Stellen ohne Kennung passen
 * auf UTM und BMN; dann gilt die Lesart, die `near` am nächsten liegt.
 */
function parseGrid(input: string, near: CoordinatePair): CoordinatePair | undefined {
  const mgrs = parseMgrs(input, near);
  if (mgrs) return mgrs;
  const candidates = [
    parseShortUtm(input, near),
    BMN_VALUES.test(input) ? parseBmn(input) : undefined,
  ].filter((c) => c !== undefined);
  return candidates.sort((a, b) => distance2(a, near) - distance2(b, near))[0];
}

/** Einzeln stehendes `O` für Ost; der Parser kennt nur das englische `E`. */
const GERMAN_EAST = /(?<!\p{L})O(?!\p{L})/giu;

/** Dezimalkomma — nicht das Trennzeichen in `47.9,16.9`, dort steht davor ein Punkt. */
const DECIMAL_COMMA = /(?<![\d.])(\d+),(\d+)(?![\d.])/g;

function parseDegrees(input: string): CoordinatePair | undefined {
  // Ganze Grade mit Komma (`47,16`) bleiben ein Paar: zuerst wie eingegeben.
  return (
    parseCoordinatePair(input) ?? parseCoordinatePair(input.replace(DECIMAL_COMMA, '$1.$2'))
  );
}

/**
 * @param near Einsatzort oder Kartenmitte; danach werden gekürzte Gitterwerte
 *   ergänzt und mehrdeutige Angaben entschieden.
 * @returns die Position, oder `undefined`, wenn die Eingabe keine Koordinate
 *   ist und als Adresse gesucht werden soll.
 */
export function parseSearchPosition(
  raw: string,
  near: CoordinatePair
): CoordinatePair | undefined {
  const input = raw.replace(/\s+/g, ' ').trim();
  if (!input) return undefined;

  const pair = parseDegrees(input) ?? parseDegrees(input.replace(GERMAN_EAST, 'E'));
  if (pair) {
    // Tabellen führen oft die Länge zuerst. Ohne Himmelsrichtung verrät das
    // nur die Gegend: 16.9/47.9 läge im Jemen, umgedreht im Einsatzgebiet.
    const swapped = { lat: pair.lng, lng: pair.lat };
    const hasDirection = /[NSEWO]/i.test(input);
    return !hasDirection && !inRegion(pair) && inRegion(swapped) ? swapped : pair;
  }

  return parseGrid(tidyGrid(input), near);
}
