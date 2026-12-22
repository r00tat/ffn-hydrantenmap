/**
 * common firestore types and functions
 * can be used on server and client side
 *
 */

import type { EinsatzmittelKategorie } from '../../common/vehicle-utils';
import type { Hydrant } from '../../common/gis-objects';
import type { SampleRateSpec } from '../../hooks/radiacode/types';
import type { FirecallArt } from '../../common/firecallArt';
import type { FirecallArchiveInfo } from '../../common/firecallArchive';

export { FIRECALL_ARTEN, type FirecallArt } from '../../common/firecallArt';

/**
 * collection names
 */
export const FIRECALL_COLLECTION_ID = 'call';
export const FIRECALL_ITEMS_COLLECTION_ID = 'item';
export const FIRECALL_HISTORY_COLLECTION_ID = 'history';
export const FIRECALL_LAYERS_COLLECTION_ID = 'layer';
export const USER_COLLECTION_ID = 'user';
export const USER_SETTINGS_COLLECTION_ID = 'userSettings';
export const GROUP_COLLECTION_ID = 'groups';
export const CLUSTER_COLLECTION_ID = 'clusters6';
export const FIRECALL_AUDITLOG_COLLECTION_ID = 'auditlog';
export const FIRECALL_CREW_COLLECTION_ID = 'crew';

/**
 * base item for all entries in a firecall
 */
export interface FirecallItem {
  id?: string;
  name: string;
  lat?: number;
  lng?: number;
  alt?: number;
  accuracy?: number;
  deleted?: boolean;
  type: string;
  beschreibung?: string;
  datum?: string;
  editable?: boolean;
  original?: FirecallItem;
  rotation?: string;
  draggable?: boolean;
  /**
   * reference to FirecallLayer
   */
  layer?: string;

  /**
   * z-index for rendering order. Higher values render on top.
   */
  zIndex?: number;

  updatedBy?: string;
  updatedAt?: string;
  creator?: string;
  created?: string;

  /**
   * Herkunft des Elements. `'mcp'` an allem, was eine verbundene Anwendung
   * über den MCP-Server geschrieben hat — siehe `common/mcp/provenance.ts`.
   * Ohne Angabe stammt es aus der Oberfläche.
   */
  source?: string;
  /** `client_id` der schreibenden Anwendung, nur bei `source: 'mcp'`. */
  mcpClientId?: string;
  /** Anzeigename der schreibenden Anwendung, nur bei `source: 'mcp'`. */
  mcpClientName?: string;

  fieldData?: Record<string, string | number | boolean>;
}

export const NON_DISPLAYABLE_ITEMS = [
  'gb',
  'diary',
  'layer',
  'fallback',
  'location',
  'spectrum',
];

export const NON_CREATE_ITEMS = ['spectrum', 'fallback'];

export interface DataSchemaField {
  key: string;
  label: string;
  unit: string;
  type: 'number' | 'text' | 'boolean' | 'computed';
  defaultValue?: string | number | boolean;
  /** Formula expression for computed fields, e.g. "dosisleistung * 0.3" */
  formula?: string;
}

export interface HeatmapConfig {
  enabled: boolean;
  activeKey: string;
  colorMode: 'auto' | 'manual';
  /** When true, auto mode uses red→yellow→green (low=red, high=green) */
  invertAutoColor?: boolean;
  /** Heatmap overlay radius in pixels (default 25) */
  radius?: number;
  /** Heatmap overlay blur in pixels (default 15) */
  blur?: number;
  min?: number;
  max?: number;
  colorStops?: { value: number; color: string }[];
  /** Visualization mode: 'heatmap' (default) or 'interpolation' */
  visualizationMode?: 'heatmap' | 'interpolation';
  /** IDW buffer radius in meters beyond convex hull boundary (default 30) */
  interpolationRadius?: number;
  /** @deprecated Use interpolationParams.power instead. Kept for migration. */
  interpolationPower?: number;
  /** Interpolation surface opacity 0-1 (default 0.6) */
  interpolationOpacity?: number;
  /** Interpolation algorithm id (default 'idw') */
  interpolationAlgorithm?: string;
  /** Interpolate in log space — produces exponential gradients around hotspots */
  interpolationLogScale?: boolean;
  /** Algorithm-specific parameters — keys match AlgorithmParamDescriptor.key */
  interpolationParams?: Record<string, number | boolean>;
  /** Color scale distribution: linear (default), log, sqrt, or quantile */
  colorScale?: 'linear' | 'log' | 'sqrt' | 'quantile';
}

export interface FirecallLayer extends FirecallItem {
  grouped?: string;
  showSummary?: string;
  summaryPosition?: string;
  clusterMode?: string;
  showLabels?: string;
  /**
   * Keys of the data fields shown in the map labels, `$name` for the item's
   * name. Missing = name only, see `resolveLabelFields`.
   */
  labelFields?: string[];
  /** Whether the layer is visible by default when opening the map (default: 'true') */
  defaultVisible?: string;
  dataSchema?: DataSchemaField[];
  heatmapConfig?: HeatmapConfig;
  layerType?: 'generic' | 'radiacode' | 'gas';
  sampleRate?: SampleRateSpec;
}

export interface DrawingStroke {
  color: string; // hex color, e.g. '#ff0000'
  width: number; // stroke width in pixels, 1–20
  points: number[][]; // [[lat, lng], ...] — RDP-simplified geo coords
  order: number; // ascending integer — determines render order
}

export interface FcAttachment {
  name: string;
  mimeType?: string;
  data: string;
}

export type FcItemAttachment = string | FcAttachment;

export interface FcMarker extends FirecallItem {
  type: 'marker';
  iconUrl?: string;
  zeichen?: string;
  attachments?: FcItemAttachment[];
  color?: string;
  showLabel?: boolean;
}

export interface Fzg extends FirecallItem {
  fw?: string;
  /**
   * Art des Einsatzmittels. Fehlt bei allen gewachsenen Einträgen — wo keine
   * gepflegt ist, leitet `einsatzmittelKategorie()` sie aus dem Namen ab.
   */
  kategorie?: EinsatzmittelKategorie;
  /**
   * Die Mannschaft **ohne** Führung, also die Zahl hinter dem Doppelpunkt der
   * Schreibweise „1:8". Die Gesamtstärke rechnet `einsatzmittelStaerke()` —
   * siehe docs/einsatzmittel-staerke.md.
   */
  besatzung?: string;
  ats?: number;
  alarmierung?: string;
  eintreffen?: string;
  abruecken?: string;
  /**
   * Fahrzeug einer fremden Organisation — Rettung, Polizei, Nachbarwehr.
   *
   * Als Zeichenkette `'true'`/`'false'` wie jedes andere Schaltfeld eines
   * Elements. Der Schalter färbt vor, trennt in der Stärketabelle eigene von
   * fremden Kräften und reiht das Fahrzeug im Personal-Board hinter die
   * eigenen (siehe docs/einsatzmittel-staerke.md).
   */
  fremd?: string;
  /**
   * Die Farbe des Balkens. Ohne Angabe Rot, bei `fremd` Blau — siehe
   * `vehicleMarkerColor()`.
   */
  color?: string;
  /**
   * Die taktische Einheit, unter der das Fahrzeug fährt. Die Einheit zählt
   * dann die Stärke ihrer Fahrzeuge, und wer sie einem Einsatzort zuordnet,
   * nimmt die Fahrzeuge mit (siehe docs/einsatzmittel-staerke.md).
   */
  tacticalUnitId?: string;
  type: 'vehicle';
}

export const TACTICAL_UNIT_TYPES = [
  'einheit',
  'trupp',
  'gruppe',
  'zug',
  'bereitschaft',
  'abschnitt',
  'bezirk',
  'lfv',
  'oebfv',
] as const;

export type TacticalUnitType = (typeof TACTICAL_UNIT_TYPES)[number];

export const TACTICAL_UNIT_LABELS: Record<TacticalUnitType, string> = {
  einheit: 'Einheit',
  trupp: 'Trupp',
  gruppe: 'Gruppe',
  zug: 'Zug',
  bereitschaft: 'Bereitschaft',
  abschnitt: 'Abschnitt',
  bezirk: 'Bezirk',
  lfv: 'LFV',
  oebfv: 'ÖBFV',
};

export interface TacticalUnit extends FirecallItem {
  type: 'tacticalUnit';
  unitType?: TacticalUnitType;
  fw?: string;
  mann?: number;
  fuehrung?: string;
  ats?: number;
  alarmierung?: string;
  eintreffen?: string;
  abruecken?: string;
  /**
   * Die Einheit darüber, etwa die Bereitschaft eines Zugs. Ihre Stärke
   * enthält dann die dieser Einheit, und sie zieht beim Versetzen mit
   * (siehe docs/einsatzmittel-staerke.md).
   */
  tacticalUnitId?: string;
}

/** Was einem Einsatzort zugeordnet werden kann: Fahrzeuge und taktische Einheiten. */
export type AssignableUnit = Fzg | TacticalUnit;

export interface Rohr extends FirecallItem {
  art: 'C' | 'B' | 'D' | 'HD' | 'Wasserwerfer' | string;
  durchfluss?: number;
  type: 'rohr';
}

export interface Diary extends FirecallItem {
  type: 'diary';
  art?: 'M' | 'B' | 'F';
  nummer?: number;
  datum: string;
  von?: string;
  an?: string;
  erledigt?: string;
  textRepresenation?: string;
}
export interface GeschaeftsbuchEintrag extends FirecallItem {
  type: 'gb';
  nummer?: number;
  ausgehend?: boolean;
  datum: string;
  von?: string;
  an?: string;
  weiterleitung?: string;
  gelesen?: string;
  erledigt?: string;
}

export interface Spectrum extends FirecallItem {
  type: 'spectrum';
  sampleName: string;
  deviceName: string;
  measurementTime: number;
  liveTime: number;
  startTime: string;
  endTime: string;
  coefficients: number[];
  counts: number[];
  matchedNuclide?: string;
  matchedConfidence?: number;
  manualNuclide?: string;
  description?: string;
}

export interface MultiPointItem extends FirecallItem {
  destLat: number;
  destLng: number;
  /** stringified LatLngPosition[] */
  positions?: string;
  distance?: number;
  color?: string;
  alwaysShowMarker?: string;
  /**
   * `'true'`, wenn Länge und Schlaucheinteilung an der Linie stehen sollen —
   * Etikett am längsten Teilstück und ein Querstrich je Schlauchgrenze.
   *
   * Steht hier und nicht an `Connection`: Eine Dammlinie hat eine Länge, nur
   * keine Schläuche. Die Querstriche entfallen dort deshalb, das Etikett nicht.
   */
  showLength?: string;
  /**
   * `'true'`, wenn der Verlauf der Straße folgen soll statt der Luftlinie
   * zwischen den Punkten. Angeboten wird die Option an der Leitung und an der
   * Linie; die Felder stehen hier, damit sie kein Schreibvorgang verliert.
   */
  streetRouting?: string;
  /**
   * `'walk'` (Standard) oder `'drive'`. Nur die Linie lässt das wählen — eine
   * Schlauchleitung folgt immer dem Fußgänger-Profil.
   */
  routingProfile?: string;
  /**
   * stringified LatLngPosition[] — der geroutete Verlauf inklusive der
   * Zuführungen von den Punkten zur Straße. Gespeichert, damit die Karte ohne
   * Routing-Aufruf zeichnen kann.
   */
  routedPositions?: string;
  /**
   * Signatur aus Punkten und Profil, für die `routedPositions` gilt bzw. für
   * die das Routing gescheitert ist (siehe `routingSignature`).
   */
  routedFor?: string;
  /** `'true'`, wenn das Routing ausgefallen ist und die Luftlinie gilt. */
  routingFailed?: string;
}

export interface Connection extends MultiPointItem {
  type: 'connection';
  dimension?: string;
  oneHozeLength?: number;
  /**
   * `'colebrook'` rechnet den Reibungsverlust über Rohrhydraulik statt über die
   * belegte AT-Tabelle. Vorbelegt ist die Tabelle — sie ist die Unterlage, mit
   * der hier ausgebildet wird. Siehe docs/loeschwasserfoerderung.md.
   */
  frictionModel?: 'table' | 'colebrook';
  /** Absolute Rauheit in mm. Nur im Rohrhydraulik-Modell wirksam. */
  rauheit?: number;
  /**
   * Örtlicher Verlust je Kupplung in bar bei 1000 l/min. Nur im
   * Rohrhydraulik-Modell wirksam: Die AT-Tabelle ist an echten
   * Schlauchleitungen gemessen und enthält die Kupplungen bereits.
   */
  kupplungsverlust?: number;
  /**
   * Löschwasserförderung über lange Wegstrecke. `'true'`, wenn der Rechner an
   * dieser Leitung aktiv ist — nur dann wird ein Höhenprofil abgefragt, eine
   * gewöhnliche Leitung kostet keine Anfrage.
   *
   * Die Felder stehen an der Leitung und nicht an `MultiPointItem`: Eine Linie
   * fördert kein Wasser. Siehe docs/loeschwasserfoerderung.md.
   */
  foerderung?: string;
  /**
   * `'true'`, wenn vom **letzten** zum ersten Punkt gefördert wird.
   *
   * Eine Leitung wird gezeichnet, wie es gerade passt; wo das Wasser herkommt,
   * steht damit nicht fest. Die Richtung entscheidet über das Vorzeichen jeder
   * Steigung und damit über die Pumpenzahl — sie ist deshalb ein eigenes Feld
   * und nicht die Zeichenrichtung. Umgekehrt wird nur gerechnet, nicht die
   * Geometrie gedreht: Das gespeicherte Höhenprofil bleibt gültig, ein Umkehren
   * kostet keine neue Abfrage.
   */
  foerderungUmgekehrt?: string;
  /** Geforderte Fördermenge in l/min. */
  foerderMenge?: number;
  /** Geforderter Druck am Ende der Leitung in bar. */
  zielDruck?: number;
  /** Ausgangsdruck einer Pumpe in bar. */
  pumpenAusgangsdruck?: number;
  /** Mindest-Eingangsdruck an der nächsten Pumpe in bar. */
  pumpenEingangsdruck?: number;
  /** Nennförderstrom einer Pumpe in l/min. */
  pumpenNennstrom?: number;
  /**
   * Anzahl parallel gelegter Leitungen. Wirkt zweifach in Gegenrichtung: bei
   * der Fördermenge als Teiler (jede Leitung trägt Q/n), beim Schlauchbedarf
   * als Faktor.
   */
  paralleleLeitungen?: number;
  /**
   * Höhenunterschied Anfang → Ende in m. Ersatzwert, der **nur** ohne
   * Höhenprofil greift — liegt eines vor, rechnet die Hydraulik abschnittsweise
   * damit, und eine Kuppe in der Mitte erzwingt eine Pumpe, auch wenn Anfang
   * und Ende gleich hoch liegen.
   */
  hoehenunterschied?: number;
  /** stringified number[] — Höhen in m an den Abtastpunkten. */
  elevationProfile?: string;
  /** Signatur der Abtastung, für die `elevationProfile` gilt. */
  elevationFor?: string;
  /** `'true'`, wenn die Höhenabfrage für diese Signatur gescheitert ist. */
  elevationFailed?: string;
  /**
   * Woher die gespeicherten Höhen kommen.
   *
   * `'terrain'` ist das eigene Höhenmodell (BEV ALS-DGM, 1 m),
   * `'opentopodata'` die Rückfallebene (EU-DEM, 25 m). Steht am Element und
   * wird im Rechner ausgewiesen: ohne diese Angabe ist eine Abweichung
   * gegenüber einem früheren Ergebnis nicht zuordenbar.
   */
  elevationSource?: 'terrain' | 'opentopodata';
  /** Welche Stufe des eigenen Höhenmodells geantwortet hat. */
  elevationLevel?: 'detail' | 'overview';
  /**
   * Abtastweite des gespeicherten Profils in m, als String wie alle
   * Zahlenfelder der Elemente.
   *
   * Gehört zum gespeicherten Zustand, damit ein Profil aus einer gröberen
   * Abtastung als gültig erkannt wird, statt bei jedem Render neu abgefragt zu
   * werden.
   */
  elevationSpacing?: string;

  /**
   * Welche Variante der Löschwasserversorgung der Rechner an dieser Leitung
   * zeigt und zusammenfasst. Fehlt das Feld, gilt `'foerderung'` — der Stand
   * vor #693. Siehe docs/pendelverkehr.md.
   */
  versorgungsart?: 'foerderung' | 'pendel' | 'vergleich';
  /** Anzahl der pendelnden Tanklöschfahrzeuge. */
  pendelFahrzeuge?: number;
  /** Tankinhalt je Fahrzeug in l. */
  pendelTankinhalt?: number;
  /** Durchschnittsgeschwindigkeit der Einsatzfahrt in km/h. */
  pendelGeschwindigkeit?: number;
  /**
   * Ergiebigkeit der Entnahmestelle in l/min.
   *
   * Ersetzt die frühere feste Füllzeit: Die war stillschweigend die Behauptung
   * „500 l/min an jeder Entnahmestelle". Fehlt das Feld, gilt der Hydrant in
   * 100 m Umkreis; gibt es auch den nicht, wird gefragt statt geraten.
   */
  pendelFuellleistung?: number;
  /** An- und Abfahren an der Entnahmestelle in min. */
  pendelRangierzeit?: number;
  /** Entleerzeit an der Einsatzstelle in min. */
  pendelEntleerzeit?: number;
  /** Verlegeleistung einer B-Leitung in m/min — Planungswert für die Aufbauzeit. */
  verlegeleistung?: number;
  /** Rüstzeit je Pumpe in min — Planungswert für die Aufbauzeit. */
  pumpenRuestzeit?: number;
}

export interface Area extends MultiPointItem {
  type: 'area';
  opacity?: number;
  alwaysShowMarker?: string;
  /** polygon area in square meters (persisted, derived from positions) */
  area?: number;
}

export interface Line extends MultiPointItem {
  type: 'line';
  opacity?: number;

  /**
   * Sandsackbedarf für den Dammbau bei Hochwasser. `'true'`, wenn der Rechner an
   * dieser Linie aktiv ist — dann ist die Linie eine **Dammlinie**.
   *
   * Die Felder stehen an der Linie und nicht an `MultiPointItem`: Eine Leitung
   * ist kein Damm. Dieselbe Aufteilung wie bei der Löschwasserförderung, die an
   * `Connection` hängt. Siehe docs/dammbau-sandsaecke.md.
   */
  dammbau?: string;
  /** Geplante Dammhöhe in m. */
  dammHoehe?: number;
  /**
   * Sicherheitszuschlag über dem erwarteten Wasserstand in m.
   *
   * Kein zweites Höhenfeld: Die Dammhöhe ist die Eingabe, das Freibord sagt,
   * welcher Wasserstand damit noch gehalten wird. Umgekehrt gerechnet gäbe es
   * zwei Wahrheiten für dieselbe Höhe.
   */
  freibord?: number;
  /** Bauweise: Pyramidenstapel, Notdamm, einreihiger Wall, Dammbalken-Ersatz. */
  dammBauweise?: 'pyramide' | 'notdamm' | 'einfach' | 'dammbalken';
  /**
   * Basisbreite je Meter Höhe.
   *
   * Nur gesetzt, wenn von Hand gerechnet werden soll: Der Bedarf des
   * Pyramidenstapels kommt aus der Verlegetabelle der Lehrunterlage, ein Wert
   * hier schaltet auf die Geometrie um. Gleiches Muster wie `hoehenunterschied`
   * an der Leitung — Handeingabe schlägt die abgeleitete Quelle.
   */
  dammBoeschung?: number;
  /** Leeres Sackmaß in cm, Schlüssel in `SACK_FORMATE`. */
  sackFormat?: string;
  /** Füllgrad des Sackes in %. */
  sackFuellgrad?: number;
  /** Schüttdichte des Sandes in t/m³. */
  sandDichte?: number;
  /** Sackreserve in % für Bruch und Fehlfüllung. */
  dammReserve?: number;
  /**
   * Was von Personal und Zeit vorgegeben ist — das andere wird gerechnet.
   *
   * `'personal'`: Kräfte eingetragen, Bauzeit ist das Ergebnis.
   * `'zeit'`: Fertigstellung eingetragen, Personalbedarf ist das Ergebnis.
   */
  dammVorgabe?: 'personal' | 'zeit';
  /** Eingesetzte Kräfte. Gilt bei `dammVorgabe: 'personal'`. */
  dammPersonal?: number;
  /** Gewünschte Fertigstellungszeit in h. Gilt bei `dammVorgabe: 'zeit'`. */
  dammZielzeit?: number;
  /** `'true'`, wenn beim Füllen eine Füllhilfe im Einsatz ist. */
  fuellTrichter?: string;
  /** `'true'`, wenn die Säcke zugebunden werden (halbiert die Füllleistung). */
  saeckeRoedeln?: string;
  /** Trageweite der Sandsackkette in m. */
  transportWeite?: number;
  /** Nutzlast eines LKW in t. */
  lkwNutzlast?: number;
  /** Säcke je Person und Stunde beim Füllen — Handeingabe statt Tabelle. */
  fuellLeistung?: number;
  /** Säcke je Person und Stunde beim Transport — Handeingabe statt Tabelle. */
  transportLeistung?: number;
  /** Säcke je Person und Stunde beim Verlegen — Handeingabe statt Tabelle. */
  verbauLeistung?: number;
  /** Woher `dammHoehe` kommt: `wasserstand`, oder nichts bei Handeingabe. */
  dammHoeheQuelle?: string;
  /** Id des Szenarios, aus dem `dammHoehe` übernommen wurde. */
  dammWasserstandId?: string;
}

/**
 * Ein Wasserstands-Szenario: Saatpunkt plus Zuschlag, und das gerechnete
 * Ergebnis als Polygonringe.
 *
 * Das Ergebnis liegt **am Element** und nicht im Speicher eines Clients: dann
 * sehen alle in der Lageführung dieselbe Fläche, sie überlebt einen Neustart
 * des Tablets, und sie braucht zum Zeichnen keine einzige Höhenkachel — im
 * Hochwasserfall der eigentliche Gewinn.
 */
export interface Wasserstand extends FirecallItem {
  /** Zuschlag in m über der Geländehöhe am Saatpunkt. */
  wasserZuschlag?: number;
  /**
   * Umkreis der Berechnung in m um den Saatpunkt. 0 heißt unbegrenzt.
   *
   * Eine Badewanne läuft über ein Seebecken hinaus weiter — der Neusiedler See
   * liegt unter jedem Hochwasserstand seiner Zuflüsse. Der Umkreis grenzt die
   * Rechnung auf den Bereich ein, um den es geht, und spart dabei Kacheln.
   */
  wasserRadius?: number;
  /** Geländehöhe am Saatpunkt in EVRF2000, beim Setzen abgetastet. */
  wasserBasisHoehe?: number;
  wasserBasisStufe?: string;
  /** Tiefenstufen als kodierte Ringe, JSON — siehe `wasserstand.ts`. */
  wasserBaender?: string;
  wasserStufe?: string;
  wasserFlaecheM2?: number;
  wasserMaxTiefe?: number;
  wasserLaengsteAchse?: number;
  wasserGerechnetAm?: string;
  /** Signatur der Eingaben, gegen die das Ergebnis gilt. */
  wasserGerechnetFuer?: string;
  wasserAbbruch?: string;
  wasserKachelnFehlend?: number;
  wasserRandModell?: number;
  wasserVereinfachungM?: number;
  wasserInselnVerworfen?: number;
  color?: string;
  opacity?: number;
}

export interface Circle extends FirecallItem {
  type: 'circle';
  radius: number;
  color?: string;
  opacity?: number;
  fill?: string;
}

export const filterActiveItems = (g: FirecallItem | Firecall) =>
  g.deleted !== true;

export const filterDisplayableItems = (g: FirecallItem) => {
  return g.deleted !== true && NON_DISPLAYABLE_ITEMS.indexOf(g.type) < 0;
};

export interface Firecall {
  id?: string;
  name: string;
  fw?: string;
  date?: string;
  description?: string;
  deleted?: boolean;
  eintreffen?: string;
  abruecken?: string;
  lat?: number;
  lng?: number;
  group?: string;
  /**
   * Art des Einsatzes: Einsatz, Übung oder sonstiger Anlass. Fehlt das Feld
   * (alle älteren Einsätze), gilt `einsatz`.
   */
  art?: FirecallArt;
  /**
   * Gecachte Route zum Einsatzort für das Fahrtenbuch — Hin- und Rückweg
   * getrennt (siehe firecallRoute.ts). Ältere Dokumente tragen hier ein
   * `distanceM`; das gilt als Cache-Fehltreffer und wird neu gemessen.
   */
  fahrtenbuchRoute?: {
    outboundM: number;
    returnM: number;
    from: [number, number];
    to: [number, number];
  };
  /**
   * Anzahl der im Fahrtenbuch erfassten Fahrten zu diesem Einsatz.
   *
   * Denormalisiert wie `fahrtenbuchRoute`, geschrieben von den
   * Fahrtenbuch-Actions bei jedem Anlegen, Bearbeiten und Löschen. Die
   * Einsatz-Übersicht zeigt damit ohne eigene Abfrage, ob die Fahrten schon
   * erfasst sind — sonst trägt sie jemand ein zweites Mal ein. Nur die Anzahl:
   * Das Einsatz-Dokument liest jedes Gruppenmitglied, das Fahrtenbuch nur wer
   * dort Mitglied ist.
   */
  fahrtenbuchEntryCount?: number;
  /**
   * Die Ausrückeordnung, nach der die Fahrzeugeinteilung den Einsatz besetzt:
   * ID, Name und Fahrzeuge in ihrer Reihenfolge. Die ID entscheidet, welche
   * Stufen des Vorschlags gelten (`withDispatchOrder`); ältere Einsätze haben
   * keine. Geschrieben von der Einteilung,
   * sobald sie die Regel bestimmt oder jemand umschaltet; gelesen vom Monitor,
   * der die Einteilungsregeln der Gruppe nicht lesen darf
   * (docs/einteilung-vorschlag.md).
   */
  dispatchOrder?: { id?: string; name: string; vehicles: string[] };
  /**
   * Leiter des Atemschutzsammelplatzes und das Füllpersonal.
   *
   * Zwei Felder am Einsatz und keine eigene Collection: Es sind zwei Angaben,
   * die auf allen drei Reitern der ASSP-Seite sichtbar sein sollen, und sie
   * ändern sich während eines Einsatzes ein- bis zweimal. Eine eigene
   * Collection wäre ein zusätzlicher Listener für zwei Strings.
   *
   * Das Füllpersonal speist die Vorschlagsliste des Feldes „Gefüllt von" im
   * Füllprotokoll.
   */
  asspLeiter?: string;
  asspFuellpersonal?: string[];
  attachments?: string[];
  /**
   * Die beiden Freitextfelder des Sybos-Einsatzberichts, von Gemini erstellt
   * und von Hand korrigierbar. Am Einsatz gespeichert, damit sie nicht bei
   * jedem Öffnen der Seite neu erzeugt werden (siehe docs/sybos-uebertrag.md).
   */
  sybosEinsatzablauf?: string;
  sybosTaetigkeit?: string;
  /**
   * Ordner dieses Einsatzes im Google Drive der Gruppe. Wird beim ersten
   * Foto-Upload gesetzt; bleibt die Wahrheit auch dann, wenn der Ordner in
   * Drive später umbenannt wird.
   */
  driveFolderId?: string;
  /**
   * „Ebene je Einsatzort": Wer einem Einsatzort ein Fahrzeug oder eine Einheit
   * zuordnet, legt es in die Ebene des Einsatzorts. Fehlt das Feld, ist es
   * aus — bei großen Einsätzen mit vielen Einsatzorten würden die Ebenen
   * sonst unübersichtlich (siehe docs/einsatzort-ebenen.md).
   */
  locationLayers?: boolean;
  /**
   * Einsatz ist auf „nur lesen" gesetzt — die Firestore-Regeln lehnen jede
   * Änderung am Einsatz und seinen Untersammlungen ab. Setzen und aufheben
   * nur per Server Action mit `gruppe.manage` (docs/einsatz-archiv.md).
   */
  readOnly?: boolean;
  readOnlyAt?: string;
  readOnlyBy?: string;
  /** Stand der Archivierung ins Drive, nur vom Server geschrieben. */
  archive?: FirecallArchiveInfo;
  autoSnapshotInterval?: number; // Minutes, 0 = disabled, default 5
  blaulichtSmsAlarmId?: string; // Legacy: primärer Alarm (bleibt für Abwärtskompatibilität)
  blaulichtSmsAlarmIds?: string[]; // Quelle der Wahrheit für zugeordnete Alarme
  [key: string]: any;
}

export function firecallAlarmIds(fc: Firecall): string[] {
  if (fc.blaulichtSmsAlarmIds && fc.blaulichtSmsAlarmIds.length > 0) {
    return fc.blaulichtSmsAlarmIds;
  }
  return fc.blaulichtSmsAlarmId ? [fc.blaulichtSmsAlarmId] : [];
}

/** Die sechs Grundfunktionen; ihre ID ist der ausgeschriebene Name. */
export type BuiltinCrewFunktion =
  | 'Feuerwehrmann'
  | 'Maschinist'
  | 'Gruppenkommandant'
  | 'Atemschutzträger'
  | 'Zugskommandant'
  | 'Einsatzleiter';

/**
 * Funktion in der Besatzung: eine Grundfunktion oder die ID einer eigenen
 * Funktion der Gruppe. Kürzel und Farben liefert `useCrewFunktionen`
 * (src/common/crewFunktionen.ts).
 */
export type CrewFunktion = BuiltinCrewFunktion | (string & {});

export interface CrewAssignment {
  id?: string;
  recipientId: string;
  name: string;
  vehicleId: string | null;
  vehicleName: string;
  funktion: CrewFunktion;
  source?: 'alarm' | 'manual'; // undefined = 'alarm' (Legacy-Einträge)
  /**
   * Qualifikationen aus BlaulichtSMS (BOT, RLF, TLF …) samt Farben, beim
   * Übernehmen der Zusagen gespeichert — so zeigen Monitor und Einteilung sie
   * auch nach Ablauf des Alarms. Fehlt bei Einträgen von Hand und älteren.
   */
  qualifications?: CrewQualification[];
  /** Free text the person sent with the BlaulichtSMS confirmation. */
  participationMessage?: string | null;
  /** Expected arrival (ISO) from the BlaulichtSMS confirmation. */
  estimatedArrival?: string | null;
  updatedAt?: string;
  updatedBy?: string;
}

/** Eine Qualifikation (in BlaulichtSMS „Funktion") eines Empfängers. */
export interface CrewQualification {
  id: string;
  shortForm: string;
  name: string;
  /** Reihenfolge laut BlaulichtSMS. */
  order: number;
  backgroundColor: string;
  color: string;
}

export function dateToYmd(date: Date) {
  return `${date.getFullYear()}-${
    date.getMonth() < 10 ? '0' : ''
  }${date.getMonth()}-${date.getDay() < 10 ? '0' : ''}${date.getDay()}`;
}

export interface FirecallHistory {
  id?: string;
  description: string;
  createdAt: string;
}

export const FIRECALL_LOCATIONS_COLLECTION_ID = 'location';

export type LocationStatus =
  | 'offen'
  | 'einsatz notwendig'
  | 'in arbeit'
  | 'erledigt'
  | 'kein einsatz';

export const LOCATION_STATUS_OPTIONS: LocationStatus[] = [
  'offen',
  'einsatz notwendig',
  'in arbeit',
  'erledigt',
  'kein einsatz',
];

export const LOCATION_STATUS_COLORS: Record<LocationStatus, string> = {
  offen: '#fbc02d',
  'einsatz notwendig': '#d32f2f',
  'in arbeit': '#f57c00',
  erledigt: '#388e3c',
  'kein einsatz': '#388e3c',
};

export interface FirecallLocation {
  id?: string;

  // Address
  street: string;
  number: string;
  city: string;

  // Details
  name: string;
  description: string;
  info: string;

  // Status
  status: LocationStatus;
  vehicles: Record<string, string>;

  /**
   * Die Ebene dieses Einsatzorts, wenn am Einsatz „Ebene je Einsatzort"
   * eingeschaltet ist. Angelegt bei der ersten Zuordnung, siehe
   * docs/einsatzort-ebenen.md.
   */
  layer?: string;

  // Times
  alarmTime?: string;
  startTime?: string;
  doneTime?: string;

  // Coordinates
  lat?: number;
  lng?: number;

  // Metadata
  created: string;
  creator: string;
  updatedAt?: string;
  updatedBy?: string;
  deleted?: boolean;

  // Import tracking
  /** Order/reference number from dispatch system for deduplication during email import */
  auftragsNummer?: string;
}

export const defaultFirecallLocation: Partial<FirecallLocation> = {
  street: '',
  number: '',
  city: 'Neusiedl am See',
  name: '',
  description: '',
  info: '',
  status: 'offen',
  vehicles: {},
};

export interface HydrantenItem extends FirecallItem, Hydrant {
  type: 'hydrant';
}

export interface AuditLogEntry {
  id?: string;
  timestamp: string;
  user: string;
  action: 'create' | 'update' | 'delete' | 'restore';
  elementType: string;
  elementId: string;
  elementName: string;
  previousValue?: Record<string, any>;
  newValue?: Record<string, any>;
}
