/**
 * Konfiguration je Gruppe. Eigene Collection statt eines Feldes am
 * Gruppen-Dokument: dessen Regel erlaubt jedem Mitglied das Lesen aller Felder.
 * Gleiche Bauweise wie `blaulichtsmsConfig` und `fahrtenbuchConfig` — Zugriff
 * ausschließlich über Admin Server Actions.
 */
export const DRIVE_CONFIG_COLLECTION_ID = 'driveConfig';

/** Höchstzahl Dateien je Upload-Anfrage — Riegel gegen eine manipulierte Anfrage. */
export const DRIVE_UPLOAD_MAX_FILES = 25;

/** Höchstgröße je Datei in Bytes (500 MB). */
export const DRIVE_UPLOAD_MAX_SIZE = 500 * 1024 * 1024;

/** Kantenlänge der Vorschaubilder in Pixeln. */
export const DRIVE_THUMBNAIL_SIZE = 400;

export interface DriveConfig {
  groupId: string;
  /** Ordner-ID des Basisordners im Shared Drive */
  baseFolderId: string;
  updatedAt: string;
  updatedBy: string;
}

/** Ergebnis der Probe eines Ordners im Shared Drive. */
export interface DriveFolderCheck {
  success: boolean;
  folderName?: string;
  /** Fehlt, wenn das Dienstkonto nur den Ordner, nicht das Drive sieht. */
  driveName?: string;
  /** Ordner liegt in einem Shared Drive (nicht in „Meine Ablage"). */
  inSharedDrive?: boolean;
  error?: string;
}

/** Ein Eintrag im Drive-Picker: Shared Drive (oberste Ebene) oder Ordner. */
export interface DriveFolderEntry {
  id: string;
  name: string;
  kind: 'drive' | 'folder';
}

/** Eine Datei im Einsatz-Ordner, wie sie der Client sieht. */
export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  /** Link in die Drive-Oberfläche; nur für Mitglieder des Shared Drives nutzbar. */
  webViewLink?: string;
  createdTime?: string;
}

/** Zustand des Drive-Abschnitts eines Einsatzes. */
export interface FirecallDriveState {
  /** Für die Gruppe ist ein Basisordner gepflegt. */
  configured: boolean;
  /** Ordnername, den der Einsatz hat oder beim ersten Upload bekommt. */
  folderName: string;
  /** Erst nach dem ersten Upload gesetzt. */
  folderId?: string;
  folderUrl?: string;
  files: DriveFile[];
}

/**
 * Ordner-ID aus einem eingefügten Drive-Link (`…/folders/<id>`,
 * `…?id=<id>`) oder die ID selbst.
 */
export function parseDriveFolderId(input: string): string {
  const trimmed = input.trim();
  const folder = trimmed.match(/\/folders\/([A-Za-z0-9_-]+)/);
  if (folder) return folder[1];
  const idParam = trimmed.match(/[?&]id=([A-Za-z0-9_-]+)/);
  if (idParam) return idParam[1];
  return trimmed;
}
