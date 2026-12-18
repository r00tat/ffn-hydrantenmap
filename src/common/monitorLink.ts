/**
 * Monitor-Links: eine Ansicht der Einsatzkarte für einen Bildschirm im
 * Feuerwehrhaus, eingebettet ins BlaulichtSMS-Dashboard
 * (docs/monitor-einbindung.md).
 *
 * Reine Daten und Prüfungen — ohne Leaflet und ohne Firebase, damit Server
 * Action, Verwaltungsseite und Monitor-Seite dieselbe Normalisierung nutzen.
 */

import { LOCALES, type Locale } from '../i18n/config';

export const MONITOR_LINK_COLLECTION_ID = 'monitorLink';

/** Was der Monitor zeigt: die Karte oder Einsatzdaten und Mannschaft. */
export const MONITOR_VIEWS = ['map', 'details'] as const;
export type MonitorView = (typeof MONITOR_VIEWS)[number];

/**
 * Ebenen der App, die auf der Monitor-Karte eingeblendet werden können — die
 * Daten-Ebenen der Hauptkarte (`Map.tsx`). `mapLayers` sind die eigenen
 * WMS-/WMTS-Kartenebenen des Einsatzes (docs/eigene-kartenebenen.md).
 */
export const MONITOR_MAP_OVERLAYS = [
  'firecall',
  'locations',
  'hydrants',
  'saugstellen',
  'risikoobjekte',
  'mapLayers',
  'liveLocations',
  'route',
  'pegelstaende',
  'wetterstationen',
  'stromausfaelle',
  'verkehr',
  'hoehenlinien',
  'streckenkilometer',
] as const;
export type MonitorMapOverlay = (typeof MONITOR_MAP_OVERLAYS)[number];

/** Abschnitte der Detailansicht, in der gewählten Reihenfolge. */
export const MONITOR_DETAIL_SECTIONS = ['firecall', 'crew', 'vehicles'] as const;
export type MonitorDetailSection = (typeof MONITOR_DETAIL_SECTIONS)[number];

/** `system` folgt der Einstellung des Browsers (`prefers-color-scheme`). */
export const MONITOR_THEMES = ['dark', 'light', 'system'] as const;
export type MonitorTheme = (typeof MONITOR_THEMES)[number];

/** `auto` folgt der Sprache des Browsers, wie die App ohne Anmeldung. */
export const MONITOR_LANGUAGES = ['auto', ...LOCALES] as const;
export type MonitorLanguage = 'auto' | Locale;

/** Das MUI-Farbschema zu einer Einstellung des Links. */
export function monitorPaletteMode(
  theme: MonitorTheme,
  prefersDark: boolean,
): 'dark' | 'light' {
  if (theme === 'system') return prefersDark ? 'dark' : 'light';
  return theme;
}

export interface MonitorMapConfig {
  /** Schlüssel aus `availableLayers` (tiles.ts). */
  baseLayer: string;
  overlays: MonitorMapOverlay[];
  /** Schlüssel aus `overlayLayers` (tiles.ts). */
  wmsOverlays: string[];
  /** Zoom auf den Einsatzort, wenn nicht auf die Elemente eingepasst wird. */
  zoom: number;
  /** Auf Einsatzort, Elemente und Anfahrt einpassen statt fester Zoomstufe. */
  fitItems: boolean;
}

export interface MonitorDetailsConfig {
  sections: MonitorDetailSection[];
  /**
   * Funktion (GK, MA, ATS …) an den Personen auf einem Fahrzeug weglassen. Die
   * Übersicht am Fahrzeug zeigt sie weiter; an der Wand ist die Liste dann
   * ruhiger, wenn nur zählt, wer auf welchem Fahrzeug sitzt.
   */
  hideCrewQualifications: boolean;
}

export interface MonitorDisplayConfig {
  theme: MonitorTheme;
  /** Faktor auf die Schriftgröße, für Bildschirme in einigen Metern Abstand. */
  fontScale: number;
  /**
   * Wie lange ein Einsatz nach seinem Datum als aktuell gilt. Danach zeigt der
   * Monitor die Ruheansicht.
   */
  maxAgeHours: number;
  /**
   * Kopfleiste mit Logo, Einsatz und Uhr. Im BlaulichtSMS-Dashboard hat die
   * Kachel oft schon eine eigene Überschrift und Uhr; dann kostet sie nur Platz.
   */
  showHeader: boolean;
  /** Sprache der Texte am Monitor, unabhängig vom Browser des Bildschirms. */
  language: MonitorLanguage;
}

export interface MonitorConfig {
  view: MonitorView;
  map: MonitorMapConfig;
  details: MonitorDetailsConfig;
  display: MonitorDisplayConfig;
}

/** Verwaltungssicht eines Links — ohne Benutzer-ID des Monitors. */
export interface MonitorLinkSummary {
  /** Der Token ist die Dokument-ID und das ganze Geheimnis des Links. */
  token: string;
  groupId: string;
  name: string;
  config: MonitorConfig;
  disabled: boolean;
  createdAt: number;
  createdByName?: string;
  updatedAt?: number;
  /** Letzter Abruf durch den Monitor, zum Erkennen verwaister Links. */
  lastSeenAt?: number;
}

/** Gespeichertes Dokument `monitorLink/{token}`. */
export interface MonitorLinkDoc extends Omit<MonitorLinkSummary, 'token'> {
  /** Firebase-Benutzer des Monitors, ein Nur-Lese-Gast des aktuellen Einsatzes. */
  monitorUid: string;
  createdBy: string;
  /** Zwischenspeicher der Anfahrt (Punkte als Objekte, Firestore kennt keine verschachtelten Arrays). */
  route?: unknown;
}

export interface MonitorRouteCache {
  firecallId: string;
  /** Ziel, für das die Route gilt; ein verschobener Einsatzort routet neu. */
  to: [number, number];
  positions: [number, number][];
}

export const MONITOR_ZOOM_MIN = 10;
export const MONITOR_ZOOM_MAX = 19;
export const MONITOR_FONT_SCALE_MIN = 0.75;
export const MONITOR_FONT_SCALE_MAX = 2;
export const MONITOR_MAX_AGE_HOURS_MIN = 1;
export const MONITOR_MAX_AGE_HOURS_MAX = 72;
export const MONITOR_NAME_MAX_LENGTH = 80;

export const DEFAULT_MONITOR_CONFIG: MonitorConfig = {
  view: 'map',
  map: {
    baseLayer: 'basemap_hdpi',
    overlays: [
      'firecall',
      'locations',
      'hydrants',
      'saugstellen',
      'risikoobjekte',
      'mapLayers',
      'liveLocations',
      'route',
    ],
    wmsOverlays: [],
    zoom: 17,
    fitItems: true,
  },
  details: { sections: ['firecall', 'crew', 'vehicles'], hideCrewQualifications: false },
  display: {
    theme: 'dark',
    fontScale: 1.25,
    maxAgeHours: 12,
    showHeader: true,
    language: 'auto',
  },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clampNumber(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function pickOne<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T,
): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

/** Nur erlaubte Werte, jeder einmal, in der übergebenen Reihenfolge. */
function pickMany<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T[],
): T[] {
  if (!Array.isArray(value)) return [...fallback];
  return value.filter(
    (entry, index): entry is T =>
      allowed.includes(entry as T) && value.indexOf(entry) === index,
  );
}

/**
 * Bringt eine Konfiguration aus Firestore oder aus dem Verwaltungsdialog in
 * eine gültige Form. Was nicht passt, fällt auf die Vorgabe zurück — der
 * Monitor hängt unbeaufsichtigt an der Wand und soll nie an einem Feld
 * scheitern.
 *
 * Die gültigen Kartenschlüssel kommen vom Aufrufer, weil `tiles.ts` Leaflet
 * importiert und im Server nicht geladen werden kann.
 */
export function normalizeMonitorConfig(
  raw: unknown,
  baseLayerKeys: readonly string[],
  wmsLayerKeys: readonly string[],
): MonitorConfig {
  const input = isRecord(raw) ? raw : {};
  const map = isRecord(input.map) ? input.map : {};
  const details = isRecord(input.details) ? input.details : {};
  const display = isRecord(input.display) ? input.display : {};
  const defaults = DEFAULT_MONITOR_CONFIG;

  return {
    view: pickOne(input.view, MONITOR_VIEWS, defaults.view),
    map: {
      baseLayer: pickOne(map.baseLayer, baseLayerKeys, defaults.map.baseLayer),
      overlays: pickMany(
        map.overlays,
        MONITOR_MAP_OVERLAYS,
        defaults.map.overlays,
      ),
      wmsOverlays: pickMany(
        map.wmsOverlays,
        wmsLayerKeys,
        defaults.map.wmsOverlays,
      ),
      zoom: Math.round(
        clampNumber(map.zoom, MONITOR_ZOOM_MIN, MONITOR_ZOOM_MAX, defaults.map.zoom),
      ),
      fitItems:
        typeof map.fitItems === 'boolean' ? map.fitItems : defaults.map.fitItems,
    },
    details: {
      sections: pickMany(
        details.sections,
        MONITOR_DETAIL_SECTIONS,
        defaults.details.sections,
      ),
      hideCrewQualifications:
        typeof details.hideCrewQualifications === 'boolean'
          ? details.hideCrewQualifications
          : defaults.details.hideCrewQualifications,
    },
    display: {
      theme: pickOne(display.theme, MONITOR_THEMES, defaults.display.theme),
      fontScale: clampNumber(
        display.fontScale,
        MONITOR_FONT_SCALE_MIN,
        MONITOR_FONT_SCALE_MAX,
        defaults.display.fontScale,
      ),
      maxAgeHours: clampNumber(
        display.maxAgeHours,
        MONITOR_MAX_AGE_HOURS_MIN,
        MONITOR_MAX_AGE_HOURS_MAX,
        defaults.display.maxAgeHours,
      ),
      showHeader:
        typeof display.showHeader === 'boolean'
          ? display.showHeader
          : defaults.display.showHeader,
      language: pickOne(display.language, MONITOR_LANGUAGES, defaults.display.language),
    },
  };
}

export interface FirecallCandidate {
  id: string;
  date?: string;
  deleted?: boolean;
}

/**
 * Der Einsatz, den der Monitor zeigt: der neueste nicht gelöschte, dessen
 * Datum höchstens `maxAgeHours` zurückliegt. Ohne einen solchen zeigt der
 * Monitor die Ruheansicht — ein Einsatz von gestern gehört nicht an die Wand,
 * wenn heute alarmiert wird und der neue Einsatz noch nicht angelegt ist.
 */
export function pickCurrentFirecall<T extends FirecallCandidate>(
  calls: T[],
  now: number,
  maxAgeHours: number,
): T | undefined {
  const oldest = now - maxAgeHours * 60 * 60 * 1000;
  let best: { call: T; time: number } | undefined;
  for (const call of calls) {
    if (call.deleted) continue;
    const time = call.date ? Date.parse(call.date) : NaN;
    if (!Number.isFinite(time) || time < oldest) continue;
    if (!best || time > best.time) best = { call, time };
  }
  return best?.call;
}

/**
 * Hintergrundkarten und WMS-Ebenen, die der Monitor anbieten darf. Als Liste
 * hier statt aus `tiles.ts`, weil die Server Action Leaflet nicht laden kann;
 * `monitorLink.tiles.test.ts` prüft, dass jeder Schlüssel dort existiert.
 */
export const MONITOR_BASE_LAYER_KEYS = [
  'basemap_hdpi',
  'basemap_ortofoto',
  'basemap_grey',
  'openstreetmap',
  'opentopomap',
  'orthofoto_bgld',
] as const;

export const MONITOR_WMS_LAYER_KEYS = [
  'adressen',
  'oberflaechenwasser',
  'riskareas',
  'floodarea',
  'floodarea_river',
  'gewaessernetz_ehyd',
  'naturgefahren_bgld',
  'schutzgebiete_bgld',
  'luftraum_austrocontrol',
] as const;

/** `normalizeMonitorConfig` mit den Kartenschlüsseln des Monitors. */
export function normalizeMonitorLinkConfig(raw: unknown): MonitorConfig {
  return normalizeMonitorConfig(
    raw,
    MONITOR_BASE_LAYER_KEYS,
    MONITOR_WMS_LAYER_KEYS,
  );
}
