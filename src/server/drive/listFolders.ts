import 'server-only';

import type { DriveFolderEntry } from '../../common/drive';
import { driveServiceAccountEmail } from '../auth/driveAuth';
import { driveClient, type drive_v3 } from './driveClient';

const FOLDER_MIME = 'application/vnd.google-apps.folder';
/** Drive-IDs bestehen nur aus diesen Zeichen; alles andere käme in die `q`-Abfrage. */
const DRIVE_ID = /^[A-Za-z0-9_-]+$/;
/** Adresse eines Dienstkontos, ohne Zeichen, die die `q`-Abfrage aufbrechen. */
const SERVICE_ACCOUNT = /^[A-Za-z0-9._@-]+$/;
/** Riegel gegen endloses Blättern; mehr Ordner auf einer Ebene zeigt der Picker nicht. */
const MAX_PAGES = 10;

type DriveLike = Pick<drive_v3.Drive, 'drives' | 'files'>;

const byName = (a: DriveFolderEntry, b: DriveFolderEntry) => a.name.localeCompare(b.name, 'de');

async function listFolderQuery(
  drive: DriveLike,
  q: string,
  corpora: 'allDrives' | 'user',
): Promise<DriveFolderEntry[]> {
  const entries: DriveFolderEntry[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await drive.files.list({
      q: `${q} and mimeType = '${FOLDER_MIME}' and trashed = false`,
      fields: 'nextPageToken,files(id,name)',
      pageSize: 200,
      pageToken,
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
      corpora,
    });
    for (const f of res.data.files ?? []) {
      if (f.id) entries.push({ id: f.id, name: f.name ?? f.id, kind: 'folder' });
    }
    pageToken = res.data.nextPageToken ?? undefined;
    if (!pageToken) break;
  }
  return entries;
}

/**
 * Ordner für den Drive-Picker, so wie das Dienstkonto sie sieht. Ohne
 * `parentId` die oberste Ebene: die Shared Drives, in denen es Mitglied ist,
 * und darunter die Ordner, auf die es selbst Schreibrecht hat. Sonst die
 * Unterordner. Dateien zeigt der Picker nicht — gewählt wird nur ein Ordner.
 *
 * Die zweite Abfrage braucht es für Ordner, die nur einzeln mit dem
 * Dienstkonto geteilt sind: `drives.list` kennt nur Drives mit Mitgliedschaft,
 * und `sharedWithMe` liefert Ordner aus Shared Drives nicht. Gesucht wird über
 * `'<Dienstkonto>' in writers` — `in readers` fände auch alles, was das Konto
 * über eine Lesefreigabe sieht (im Objektplan-Drive über hundert Ordner), und
 * dort kann das Archiv ohnehin nicht schreiben.
 *
 * Bewusst über das Dienstkonto und nicht über den Google Picker im Browser:
 * Schreiben tut beim Archivieren das Dienstkonto. Was hier auftaucht, kann
 * es also auch erreichen; ein Ordner aus dem eigenen Drive des Nutzers
 * fiele erst beim Archivieren auf.
 *
 * Ohne eigene Berechtigungsprüfung: Die Server Action davor entscheidet.
 */
export async function listDriveFolders(
  parentId?: string,
  drive: DriveLike = driveClient(),
  serviceAccount?: string | null,
): Promise<DriveFolderEntry[]> {
  if (!parentId) {
    const drives: DriveFolderEntry[] = [];
    let pageToken: string | undefined;
    for (let page = 0; page < MAX_PAGES; page++) {
      const res = await drive.drives.list({
        pageSize: 100,
        pageToken,
        fields: 'nextPageToken,drives(id,name)',
      });
      for (const d of res.data.drives ?? []) {
        if (d.id) drives.push({ id: d.id, name: d.name ?? d.id, kind: 'drive' });
      }
      pageToken = res.data.nextPageToken ?? undefined;
      if (!pageToken) break;
    }

    const email = serviceAccount === undefined ? await driveServiceAccountEmail() : serviceAccount;
    const shared =
      email && SERVICE_ACCOUNT.test(email)
        ? await listFolderQuery(drive, `'${email}' in writers`, 'user')
        : [];
    return [...drives.sort(byName), ...shared.sort(byName)];
  }

  if (!DRIVE_ID.test(parentId)) {
    throw new Error('invalid folder id');
  }
  const folders = await listFolderQuery(drive, `'${parentId}' in parents`, 'allDrives');
  return folders.sort(byName);
}
