import 'server-only';

import type { DriveFolderEntry } from '../../common/drive';
import { driveClient, type drive_v3 } from './driveClient';

const FOLDER_MIME = 'application/vnd.google-apps.folder';
/** Drive-IDs bestehen nur aus diesen Zeichen; alles andere käme in die `q`-Abfrage. */
const DRIVE_ID = /^[A-Za-z0-9_-]+$/;
/** Riegel gegen endloses Blättern; mehr Ordner auf einer Ebene zeigt der Picker nicht. */
const MAX_PAGES = 10;

type DriveLike = Pick<drive_v3.Drive, 'drives' | 'files'>;

const byName = (a: DriveFolderEntry, b: DriveFolderEntry) => a.name.localeCompare(b.name, 'de');

/**
 * Ordner für den Drive-Picker, so wie das Dienstkonto sie sieht: ohne
 * `parentId` die Shared Drives, in denen es Mitglied ist, sonst die
 * Unterordner.
 *
 * Ordner, die nur einzeln mit dem Dienstkonto geteilt sind, tauchen hier nicht
 * auf: `drives.list` kennt nur Drives mit Mitgliedschaft, und `sharedWithMe`
 * liefert praktisch nur „Meine Ablage" — dort hat das Dienstkonto keinen
 * Speicherplatz. Für solche Ordner öffnet der Picker einen eingefügten Link
 * (`openArchiveDriveFolder`). Dateien zeigt der Picker nicht — gewählt wird nur ein Ordner.
 *
 * Bewusst über das Dienstkonto und nicht über den Google Picker im Browser:
 * Schreiben tut beim Archivieren das Dienstkonto. Was hier auftaucht, kann
 * es also auch beschreiben; ein Ordner aus dem eigenen Drive des Nutzers
 * fiele erst beim Archivieren auf.
 *
 * Ohne eigene Berechtigungsprüfung: Die Server Action davor entscheidet.
 */
export async function listDriveFolders(
  parentId?: string,
  drive: DriveLike = driveClient(),
): Promise<DriveFolderEntry[]> {
  const entries: DriveFolderEntry[] = [];
  let pageToken: string | undefined;

  if (!parentId) {
    for (let page = 0; page < MAX_PAGES; page++) {
      const res = await drive.drives.list({
        pageSize: 100,
        pageToken,
        fields: 'nextPageToken,drives(id,name)',
      });
      for (const d of res.data.drives ?? []) {
        if (d.id) entries.push({ id: d.id, name: d.name ?? d.id, kind: 'drive' });
      }
      pageToken = res.data.nextPageToken ?? undefined;
      if (!pageToken) break;
    }
    return entries.sort(byName);
  }

  if (!DRIVE_ID.test(parentId)) {
    throw new Error('invalid folder id');
  }
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await drive.files.list({
      q: `'${parentId}' in parents and mimeType = '${FOLDER_MIME}' and trashed = false`,
      fields: 'nextPageToken,files(id,name)',
      pageSize: 200,
      pageToken,
      orderBy: 'name',
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
      corpora: 'allDrives',
    });
    for (const f of res.data.files ?? []) {
      if (f.id) entries.push({ id: f.id, name: f.name ?? f.id, kind: 'folder' });
    }
    pageToken = res.data.nextPageToken ?? undefined;
    if (!pageToken) break;
  }
  return entries.sort(byName);
}
