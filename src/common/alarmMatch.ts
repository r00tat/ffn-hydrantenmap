/**
 * Erkennt BlaulichtSMS-Alarme, die zum selben Einsatz gehören.
 *
 * Zum selben Einsatz kommen oft mehrere Alarme: derselbe LSZ-Text über zwei
 * Alarmwege („Sirene“ und „SA6“), eine Nachalarmierung mit anderem Zusatztext
 * oder eine von Hand geschriebene Nachalarmierung als Freitext. Der Aufbau der
 * LSZ-Texte hinter der Alarmstufe ist nicht fest (Stichwort oder Objekt fehlen
 * manchmal), ein Vergleich nach Segmentposition trägt deshalb nicht.
 *
 * Die Regel stützt sich auf das Zeitfenster und nutzt den Text nur, um einen
 * Widerspruch zu erkennen. Hintergrund: docs/blaulicht-sms.md.
 */
import type { BlaulichtSmsAlarm } from './blaulichtsms';

/** Höchster Abstand zweier Alarme desselben Einsatzes. */
export const SAME_INCIDENT_WINDOW_MS = 15 * 60 * 1000;

/** Ab diesem Abstand widersprechen die Koordinaten zweier LSZ-Alarme. */
export const SAME_INCIDENT_MAX_DISTANCE_M = 1000;

const LEVEL_PATTERN = /^(B[1-4]|T[1-3]|G[1-3]|BMA|BOOT)$/i;
const ROUTE_PATTERN = /^(sirene|sa\d+)$/;

/** Wörter, die nichts über den Einsatzort sagen. */
const FILLER_WORDS = new Set([
  'polizei',
  'rettung',
  'melder',
  'vor',
  'ort',
  'wird',
  'werden',
  'benoetigt',
  'nachalarmierung',
  'und',
  'der',
  'die',
  'das',
  'richtung',
  'zwischen',
  'brandeinsatz',
  'technischer',
  'einsatz',
  'strasse',
  'gasse',
  'weg',
  'platz',
]);

type AlarmKind = 'brand' | 'technik' | 'schadstoff';

function segments(text: string): string[] {
  return text.split('/').map((s) => s.trim());
}

/** LSZ-Text: `<Feuerwehr>/<Alarmweg>/<Stufe>/…` mit mindestens 5 Segmenten. */
export function isStructuredAlarmText(text: string): boolean {
  return segments(text).length >= 5;
}

/** Alarmstufe wie `B3`, `T1`, `G2`, `BMA` oder `BOOT`, sonst `null`. */
export function extractAlarmLevel(text: string): string | null {
  const candidates = isStructuredAlarmText(text)
    ? segments(text).slice(2)
    : text.split(/\s+/);
  const level = candidates.find((c) => LEVEL_PATTERN.test(c.trim()));
  return level ? level.trim().toUpperCase() : null;
}

function levelKind(level: string | null): AlarmKind | null {
  if (!level) return null;
  if (level === 'BMA' || (level.startsWith('B') && level !== 'BOOT')) {
    return 'brand';
  }
  if (level === 'BOOT' || level.startsWith('T')) return 'technik';
  if (level.startsWith('G')) return 'schadstoff';
  return null;
}

function normalizeWord(word: string): string {
  return word
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss');
}

function words(text: string): string[] {
  return normalizeWord(text)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 0);
}

/**
 * Wörter, die den Einsatzort beschreiben: ohne Feuerwehrname (erstes Segment
 * eines LSZ-Texts), Alarmweg, Alarmstufe, Füllwörter und Zahlen.
 */
export function locationWords(text: string): Set<string> {
  const ignored = new Set<string>();
  if (isStructuredAlarmText(text)) {
    for (const w of words(segments(text)[0])) ignored.add(w);
  }
  const level = extractAlarmLevel(text);
  if (level) ignored.add(level.toLowerCase());

  const result = new Set<string>();
  for (const w of words(text)) {
    if (w.length < 3) continue;
    if (/^\d+$/.test(w)) continue;
    if (ROUTE_PATTERN.test(w)) continue;
    if (FILLER_WORDS.has(w) || ignored.has(w)) continue;
    result.add(w);
  }
  return result;
}

function alarmCoordinates(
  alarm: BlaulichtSmsAlarm,
): { lat: number; lon: number } | null {
  return alarm.geolocation?.coordinates ?? alarm.coordinates ?? null;
}

/** Entfernung zweier Punkte in Metern (Haversine). */
function distanceMeters(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function alarmTime(alarm: BlaulichtSmsAlarm): number {
  return new Date(alarm.alarmDate).getTime();
}

/**
 * Spricht der Text gegen denselben Einsatz? Unabhängig von der Zeit: Ort
 * (nur zwei LSZ-Texte) oder Art ohne gemeinsames Ortswort.
 */
function contradicts(a: BlaulichtSmsAlarm, b: BlaulichtSmsAlarm): boolean {
  // Ort: nur bei zwei LSZ-Texten. Ein von Hand geschriebener Alarm kann die
  // Koordinaten des Verfassers oder des Feuerwehrhauses tragen.
  if (isStructuredAlarmText(a.alarmText) && isStructuredAlarmText(b.alarmText)) {
    const ca = alarmCoordinates(a);
    const cb = alarmCoordinates(b);
    if (ca && cb && distanceMeters(ca, cb) > SAME_INCIDENT_MAX_DISTANCE_M) {
      return true;
    }
  }

  // Art: verschiedene Art (Brand/Technik/Schadstoff) und kein gemeinsames
  // Ortswort. Eine Stufenerhöhung derselben Art widerspricht nie.
  const ka = levelKind(extractAlarmLevel(a.alarmText));
  const kb = levelKind(extractAlarmLevel(b.alarmText));
  if (ka && kb && ka !== kb) {
    const wa = locationWords(a.alarmText);
    const shared = [...locationWords(b.alarmText)].some((w) => wa.has(w));
    if (!shared) return true;
  }

  return false;
}

/**
 * Gehören zwei Alarme zum selben Einsatz? Ja, wenn sie höchstens 15 Minuten
 * auseinanderliegen und nichts dagegen spricht.
 */
export function isSameIncident(
  a: BlaulichtSmsAlarm,
  b: BlaulichtSmsAlarm,
): boolean {
  const ta = alarmTime(a);
  const tb = alarmTime(b);
  if (!Number.isFinite(ta) || !Number.isFinite(tb)) return false;
  if (Math.abs(ta - tb) > SAME_INCIDENT_WINDOW_MS) return false;
  return !contradicts(a, b);
}

function byDate(a: BlaulichtSmsAlarm, b: BlaulichtSmsAlarm): number {
  return alarmTime(a) - alarmTime(b);
}

/**
 * Alle Alarme, die über `isSameIncident` mit `primary` verbunden sind, auch
 * über Zwischenschritte. Enthält `primary`, nach Alarmzeit aufsteigend, ohne
 * doppelte IDs.
 *
 * Zwei Grenzen gegen das Verketten getrennter Einsätze:
 * - Ein Freitext-Alarm schließt sich an, wird aber nicht selbst zum
 *   Zwischenschritt. Ihm fehlen Ort und meist Alarmstufe, er widerspräche
 *   also keinem Alarm und verbände sonst zwei Einsätze, die zufällig um ihn
 *   herum liegen.
 * - Ein Kandidat darf keinem Alarm widersprechen, der schon dazugehört
 *   (Ort oder Art) — auch nicht über einen Freitext-Alarm als Ausgangspunkt.
 */
export function findRelatedAlarms(
  primary: BlaulichtSmsAlarm,
  alarms: readonly BlaulichtSmsAlarm[],
): BlaulichtSmsAlarm[] {
  const pool = new Map<string, BlaulichtSmsAlarm>();
  for (const a of alarms) {
    if (!pool.has(a.alarmId)) pool.set(a.alarmId, a);
  }
  pool.delete(primary.alarmId);

  const related: BlaulichtSmsAlarm[] = [primary];
  const queue: BlaulichtSmsAlarm[] = [primary];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const [id, candidate] of pool) {
      if (!isSameIncident(current, candidate)) continue;
      if (related.some((member) => contradicts(member, candidate))) continue;
      pool.delete(id);
      related.push(candidate);
      if (isStructuredAlarmText(candidate.alarmText)) queue.push(candidate);
    }
  }
  return related.sort(byDate);
}

/**
 * Der Alarm, dessen Text den Einsatz beschreibt: der älteste LSZ-Text, sonst
 * der älteste Alarm. Eine von Hand geschriebene Nachalarmierung sagt weniger
 * als der Text der Leitstelle.
 */
export function pickPrimaryAlarm(
  related: readonly BlaulichtSmsAlarm[],
): BlaulichtSmsAlarm {
  if (related.length === 0) {
    throw new Error('pickPrimaryAlarm needs at least one alarm');
  }
  const sorted = [...related].sort(byDate);
  return sorted.find((a) => isStructuredAlarmText(a.alarmText)) ?? sorted[0];
}
