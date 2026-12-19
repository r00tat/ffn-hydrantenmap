import 'server-only';

import type { DriveFolderCheck } from '../../common/drive';
import { driveClient } from './driveClient';

/**
 * Holt die Metadaten eines Ordners im Shared Drive. Ohne diese Probe fällt
 * eine falsch kopierte ID erst beim ersten Upload auf — und dann dem Nutzer,
 * nicht dem, der den Ordner eingetragen hat.
 *
 * Ohne eigene Berechtigungsprüfung: Die Server Action davor entscheidet, wer
 * prüfen darf (Admin für den Foto-Ordner, `gruppe.manage` für den Archivordner).
 */
export async function inspectDriveFolder(folderId: string): Promise<DriveFolderCheck> {
  try {
    const drive = driveClient();
    const folder = await drive.files.get({
      fileId: folderId.trim(),
      fields: 'id,name,mimeType,driveId',
      supportsAllDrives: true,
    });
    if (folder.data.mimeType !== 'application/vnd.google-apps.folder') {
      return { success: false, error: 'notAFolder' };
    }
    let driveName: string | undefined;
    if (folder.data.driveId) {
      const shared = await drive.drives.get({ driveId: folder.data.driveId });
      driveName = shared.data.name ?? undefined;
    }
    return {
      success: true,
      folderName: folder.data.name ?? undefined,
      driveName,
    };
  } catch (err) {
    console.error('drive folder check failed', err);
    return { success: false, error: (err as Error).message };
  }
}
