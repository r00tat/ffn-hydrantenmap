/**
 * Archivierung von Einsätzen: auf „nur lesen" setzen, als PDF und Sicherung
 * ins Google Drive exportieren und danach optional löschen.
 *
 * Hintergrund und Ablauf: docs/einsatz-archiv.md.
 */

/**
 * Archivvermerk je Einsatz (`firecallArchive/{firecallId}`).
 *
 * Eigene Collection und nicht nur ein Feld am Einsatz: Nach dem Löschen gibt
 * es den Einsatz nicht mehr, der Vermerk mit dem Link in den Drive-Ordner
 * soll aber bleiben. Nur der Server schreibt.
 */
export const FIRECALL_ARCHIVE_COLLECTION_ID = 'firecallArchive';

/**
 * Archivordner je Gruppe (`firecallArchiveConfig/{groupId}`). Eigene
 * Collection neben `driveConfig` (Foto-Ordner): Den Foto-Ordner pflegt nur der
 * Admin, den Archivordner auch der Gruppen-Admin. Nur Server Actions lesen
 * und schreiben.
 */
export const FIRECALL_ARCHIVE_CONFIG_COLLECTION_ID = 'firecallArchiveConfig';

export interface FirecallArchiveConfig {
  groupId: string;
  /** Ordner-ID im Shared Drive, unter dem je Jahr und Einsatz abgelegt wird. */
  archiveFolderId: string;
  updatedAt: string;
  updatedBy: string;
}

/** Dateinamen im Archivordner eines Einsatzes. */
export const ARCHIVE_PDF_FILE = 'Einsatzbericht.pdf';
export const ARCHIVE_BACKUP_FILE = 'Sicherung.json';
export const ARCHIVE_MANIFEST_FILE = 'Manifest.json';
export const ARCHIVE_ATTACHMENTS_FOLDER = 'Anhänge';

/**
 * Obergrenze der Anhänge eines Einsatzes, die in die Sicherung eingebettet
 * werden. Die Sicherung entsteht im Speicher des Cloud-Run-Dienstes (1 GiB);
 * Base64 bläht um ein Drittel auf, JSON.stringify verdoppelt kurzzeitig.
 * Darüber bricht die Archivierung mit einer Meldung ab, statt den Container
 * mitsamt allen laufenden Anfragen abzuräumen.
 */
export const ARCHIVE_MAX_ATTACHMENT_BYTES = 150 * 1024 * 1024;

export type ArchiveStatus = 'archived' | 'deleted';

/**
 * Anzahl der Dokumente je Teil der Sicherung. Dieselben Schlüssel stehen im
 * Manifest, im Archivvermerk und in der Prüfung gegen Firestore.
 */
export interface ArchiveCounts {
  items: number;
  /** Striche aller Zeichnungen des aktuellen Stands. */
  strokes: number;
  layers: number;
  mapLayers: number;
  locations: number;
  chat: number;
  crew: number;
  atemschutzTrupps: number;
  atemschutzAusgaben: number;
  geraetEinsatz: number;
  kostenersatz: number;
  auditlog: number;
  history: number;
  /** Elemente aller Verlaufsstände zusammen. */
  historyItems: number;
  attachments: number;
}

export const ARCHIVE_COUNT_KEYS: readonly (keyof ArchiveCounts)[] = [
  'items',
  'strokes',
  'layers',
  'mapLayers',
  'locations',
  'chat',
  'crew',
  'atemschutzTrupps',
  'atemschutzAusgaben',
  'geraetEinsatz',
  'kostenersatz',
  'auditlog',
  'history',
  'historyItems',
  'attachments',
];

/** Eine Datei im Archivordner, wie sie nach dem Hochladen geprüft wurde. */
export interface ArchiveFileInfo {
  name: string;
  driveFileId: string;
  size: number;
  /** MD5 laut Drive, gegen die lokal berechnete Summe geprüft. */
  md5: string;
}

/** Zusammenfassung der Archivierung am Einsatz und im Archivvermerk. */
export interface FirecallArchiveInfo {
  status: ArchiveStatus;
  archivedAt: string;
  archivedBy: string;
  folderId: string;
  folderUrl: string;
  counts: ArchiveCounts;
  files: ArchiveFileInfo[];
  /** Hinweise, die die Archivierung nicht verhindert haben (etwa Karte). */
  warnings?: string[];
  deletedAt?: string;
  deletedBy?: string;
}

/** Archivvermerk in `firecallArchive/{firecallId}`. */
export interface FirecallArchiveRecord extends FirecallArchiveInfo {
  firecallId: string;
  name: string;
  date?: string;
  group?: string;
}
