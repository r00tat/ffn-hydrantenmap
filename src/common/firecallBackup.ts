/**
 * Format der Einsatz-Sicherung (JSON). Gemeinsam für den Export im Browser
 * (`hooks/useExport.ts`) und die Archivierung am Server
 * (`server/archive/firecallBackup.ts`) — beide schreiben dieselbe Datei, die
 * der Import im Browser zurückspielt. Siehe docs/einsatz-backup.md.
 */
import type {
  AtemschutzAusgabe,
  AtemschutzTrupp,
} from './atemschutz';
import type { ChatMessage } from './chat';
import type { GeraetEinsatz } from './geraet';
import type { KostenersatzCalculation } from './kostenersatz';
import type { FirecallMapLayer } from './mapLayers';
import type {
  AuditLogEntry,
  CrewAssignment,
  DrawingStroke,
  Firecall,
  FirecallHistory,
  FirecallItem,
  FirecallLayer,
  FirecallLocation,
} from '../components/firebase/firestore';

/**
 * Format des Sicherungs-JSON. Wird beim Export mitgeschrieben, damit ein
 * künftiger Import eine ältere Datei erkennen und migrieren kann. Dateien ohne
 * das Feld stammen aus der Zeit davor und gelten als Version 1.
 */
export const BACKUP_VERSION = 2;

/**
 * Teile der Sicherung, die beim Export weggelassen werden dürfen.
 *
 * Genau die drei, die einen großen Einsatz groß und langsam machen: Jeder
 * Verlaufseintrag ist eine Kopie aller Elemente samt Strichen, das Audit-Log
 * wächst mit jeder einzelnen Änderung, und Anhänge landen als Base64 in der
 * Datei. Was die Lage selbst ausmacht — Elemente, Ebenen, Einsatzorte,
 * Tagebuch, Atemschutz — bleibt immer drin.
 */
export type BackupSection = 'history' | 'auditlog' | 'attachments';

export const BACKUP_SECTIONS: readonly BackupSection[] = [
  'history',
  'auditlog',
  'attachments',
];

/** Exported drawing item with embedded strokes */
export interface ExportDrawingItem extends FirecallItem {
  type: 'drawing';
  strokes?: DrawingStroke[];
}

/** History entry with snapshot data */
export interface ExportHistoryEntry extends FirecallHistory {
  /**
   * Zeichnungen im Snapshot tragen ihre Striche mit — die liegen in der
   * Untersammlung `stroke` und nicht im Item-Dokument.
   */
  snapshotItems?: (FirecallItem | ExportDrawingItem)[];
  snapshotLayers?: FirecallLayer[];
}

/** Firecall attachment downloaded as base64 */
export interface ExportFirecallAttachment {
  name: string;
  mimeType?: string;
  data: string;
  originalUrl: string;
}

/**
 * Der komplette Einsatz als eine Datei.
 *
 * `call/{id}/livelocation` bleibt bewusst draußen: die Standorte sind nur
 * während des laufenden Einsatzes gültig und in einer Kopie irreführend. Die
 * Einsatz-Fotos im Google Drive ebenso — gesichert wird nur `driveFolderId`,
 * siehe `docs/einsatz-backup.md`.
 */
export interface FirecallExport extends Firecall {
  /** Format der Datei, siehe `BACKUP_VERSION`. */
  backupVersion?: number;
  /**
   * Beim Export bewusst weggelassene Teile. Fehlt das Feld, ist die Sicherung
   * vollständig. Steht in der Datei, damit der Import ein leeres `history`
   * nicht für einen Einsatz ohne Verlauf hält.
   */
  omitted?: BackupSection[];
  items: FirecallItem[];
  chat: ChatMessage[];
  layers: FirecallLayer[];
  /**
   * Eigene Kartenebenen (WMS/WMTS). Optional, weil Exporte aus der Zeit vor
   * dem Feature den Schlüssel nicht tragen.
   */
  mapLayers?: FirecallMapLayer[];
  history: ExportHistoryEntry[];
  locations: FirecallLocation[];
  kostenersatz: KostenersatzCalculation[];
  auditlog: AuditLogEntry[];
  /** Besatzung je Fahrzeug — `call/{id}/crew`. */
  crew?: CrewAssignment[];
  /**
   * Bereitstellungen der Atemschutztrupps — `call/{id}/atemschutzTrupp`.
   *
   * Das Füllprotokoll fehlt hier bewusst: Es liegt seit dem Umzug unter der
   * Gruppe und ist kein Einsatzinhalt mehr. Würde es mitgesichert und beim
   * Import zurückgeschrieben, stünde jede Füllung zweimal da — einmal mit dem
   * alten Einsatzbezug, einmal mit dem neuen des importierten Einsatzes.
   */
  atemschutzTrupps?: AtemschutzTrupp[];
  /** Ausgabe und Rücknahme der Ausrüstung — `call/{id}/atemschutzAusgabe`. */
  atemschutzAusgaben?: AtemschutzAusgabe[];
  /**
   * Geräte und Material im Einsatz — `call/{id}/geraetEinsatz`, seit
   * `backupVersion` 2. Wird gesichert, beim Import aber nicht zurückgespielt
   * (siehe `geraetEinsatzSkipped`).
   */
  geraetEinsatz?: GeraetEinsatz[];
  firecallAttachments?: ExportFirecallAttachment[];
}
