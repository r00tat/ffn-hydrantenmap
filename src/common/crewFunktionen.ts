/**
 * Funktionen der Besatzung (FM, MA, GK, ATS, ZK, EL und eigene) samt Kürzel
 * und Farben — je Gruppe einstellbar, sonst die Vorgaben unten. Eine Quelle
 * für Besatzungs-Board, Einteilung, Fahrzeug-Popup und Monitor, damit eine
 * Funktion überall gleich aussieht (docs/monitor-einbindung.md, Abschnitt
 * „Funktionen der Besatzung").
 *
 * Die ID ist der Wert, der in `call/{id}/crew` als `funktion` steht. Für die
 * sechs Grundfunktionen ist das der ausgeschriebene Name wie bisher, deshalb
 * bleiben alte Einträge gültig. Grundfunktionen lassen sich nicht löschen,
 * nur ausblenden: Maschinist und Atemschutzträger haben im Code eine
 * Bedeutung (Fahrer im Fahrtenbuch, Zählung der Atemschutzträger).
 */

/** Dokument unter `groups/{groupId}/groupConfig/`. */
export const CREW_FUNKTIONEN_DOC_ID = 'crewFunktionen';

export const DEFAULT_CREW_FUNKTION = 'Feuerwehrmann';

export interface CrewFunktionDef {
  id: string;
  name: string;
  shortForm: string;
  backgroundColor?: string;
  color?: string;
  borderColor?: string;
  /** Nicht mehr zur Auswahl; bestehende Einträge zeigen sie weiter an. */
  hidden?: boolean;
  /** Grundfunktion: nicht löschbar. Wird beim Auflösen gesetzt. */
  builtin: boolean;
}

/** Gespeichert wird ohne `builtin`, das ergibt sich aus der ID. */
export type StoredCrewFunktion = Omit<CrewFunktionDef, 'builtin'>;

/**
 * Vorgaben der Feuerwehr: GK grün, MA blau, ATS gelb, ZK schwarz auf weiß
 * mit Rahmen, EL violett mit schwarzer Schrift. FM ist die Vorgabe der
 * Mannschaft und bekommt kein Kennzeichen.
 */
export const BUILTIN_CREW_FUNKTIONEN: readonly CrewFunktionDef[] = [
  { id: 'Feuerwehrmann', name: 'Feuerwehrmann', shortForm: 'FM', builtin: true },
  {
    id: 'Maschinist',
    name: 'Maschinist',
    shortForm: 'MA',
    backgroundColor: '#1565c0',
    color: '#ffffff',
    builtin: true,
  },
  {
    id: 'Gruppenkommandant',
    name: 'Gruppenkommandant',
    shortForm: 'GK',
    backgroundColor: '#2e7d32',
    color: '#ffffff',
    builtin: true,
  },
  {
    id: 'Atemschutzträger',
    name: 'Atemschutzträger',
    shortForm: 'ATS',
    backgroundColor: '#f9a825',
    color: '#000000',
    builtin: true,
  },
  {
    id: 'Zugskommandant',
    name: 'Zugskommandant',
    shortForm: 'ZK',
    backgroundColor: '#ffffff',
    color: '#000000',
    borderColor: '#000000',
    builtin: true,
  },
  {
    id: 'Einsatzleiter',
    name: 'Einsatzleiter',
    shortForm: 'EL',
    backgroundColor: '#e200ff',
    color: '#000000',
    builtin: true,
  },
];

const BUILTIN_BY_ID = new Map(BUILTIN_CREW_FUNKTIONEN.map((f) => [f.id, f]));

const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const MAX_NAME = 60;
const MAX_SHORT = 6;

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function color(value: unknown): string | undefined {
  return typeof value === 'string' && HEX_COLOR.test(value) ? value.toLowerCase() : undefined;
}

function sanitize(raw: unknown): CrewFunktionDef | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const entry = raw as Record<string, unknown>;
  const id = text(entry.id, 80);
  if (!id) return undefined;
  const builtin = BUILTIN_BY_ID.get(id);
  const name = text(entry.name, MAX_NAME) || builtin?.name || '';
  const shortForm = text(entry.shortForm, MAX_SHORT) || builtin?.shortForm || '';
  if (!name || !shortForm) return undefined;
  const def: CrewFunktionDef = { id, name, shortForm, builtin: !!builtin };
  const backgroundColor = color(entry.backgroundColor);
  const fg = color(entry.color);
  const borderColor = color(entry.borderColor);
  if (backgroundColor) def.backgroundColor = backgroundColor;
  if (fg) def.color = fg;
  if (borderColor) def.borderColor = borderColor;
  if (entry.hidden === true) def.hidden = true;
  return def;
}

/**
 * Die Funktionen einer Gruppe aus dem gespeicherten Dokument (oder seiner
 * Liste), bereinigt: gültige Farben, eindeutige IDs, alle Grundfunktionen.
 * Ohne Konfiguration die Vorgaben. Läuft im Browser beim Lesen und am
 * Server vor dem Speichern.
 */
export function resolveCrewFunktionen(stored: unknown): CrewFunktionDef[] {
  const list = Array.isArray(stored)
    ? stored
    : stored && typeof stored === 'object' && Array.isArray((stored as { funktionen?: unknown }).funktionen)
      ? (stored as { funktionen: unknown[] }).funktionen
      : [];
  const result: CrewFunktionDef[] = [];
  const seen = new Set<string>();
  for (const raw of list) {
    const def = sanitize(raw);
    if (!def || seen.has(def.id)) continue;
    seen.add(def.id);
    result.push(def);
  }
  // Eine fehlende Grundfunktion kommt zurück: Gelöscht wird sie nie.
  for (const builtin of BUILTIN_CREW_FUNKTIONEN) {
    if (!seen.has(builtin.id)) result.push({ ...builtin });
  }
  return result;
}

/** Zum Speichern: ohne das abgeleitete `builtin` und ohne leere Felder. */
export function toStoredCrewFunktionen(list: readonly CrewFunktionDef[]): StoredCrewFunktion[] {
  return resolveCrewFunktionen(list).map((def) => {
    const stored: StoredCrewFunktion = { id: def.id, name: def.name, shortForm: def.shortForm };
    if (def.backgroundColor) stored.backgroundColor = def.backgroundColor;
    if (def.color) stored.color = def.color;
    if (def.borderColor) stored.borderColor = def.borderColor;
    if (def.hidden) stored.hidden = true;
    return stored;
  });
}

/**
 * Die Funktion zu einem gespeicherten Wert. Eine inzwischen gelöschte eigene
 * Funktion steht weiter mit ihrem Wert da, statt still zu FM zu werden.
 */
export function findCrewFunktion(
  list: readonly CrewFunktionDef[],
  id: string | undefined,
): CrewFunktionDef {
  const wanted = id || DEFAULT_CREW_FUNKTION;
  const found = list.find((f) => f.id === wanted);
  if (found) return found;
  const builtin = BUILTIN_BY_ID.get(wanted);
  if (builtin) return builtin;
  return {
    id: wanted,
    name: wanted,
    shortForm: wanted.slice(0, 3).toUpperCase(),
    builtin: false,
  };
}

/** Farben einer Funktion für einen Chip oder eine gewählte Schaltfläche. */
export function crewFunktionChipSx(def: CrewFunktionDef): {
  backgroundColor?: string;
  color?: string;
  border?: string;
} {
  const sx: { backgroundColor?: string; color?: string; border?: string } = {};
  if (def.backgroundColor) sx.backgroundColor = def.backgroundColor;
  if (def.color) sx.color = def.color;
  if (def.borderColor) sx.border = `2px solid ${def.borderColor}`;
  return sx;
}

/** ID für eine neue eigene Funktion. */
export function newCustomFunktionId(existing: readonly string[]): string {
  for (;;) {
    const id = `c-${Math.random().toString(36).slice(2, 10)}`;
    if (!existing.includes(id)) return id;
  }
}
