import 'server-only';

import { Readable } from 'node:stream';
import type { drive_v3 } from '@googleapis/drive';
import { escapeDriveQueryValue } from '../../common/driveFolderName';
import { ensureFolder } from '../drive/firecallFolder';

const SHARED = { supportsAllDrives: true } as const;

export interface UploadedDriveFile {
  id: string;
  md5Checksum?: string | null;
  size?: string | null;
}

/** Datei mit exaktem Namen direkt im Ordner, sonst `undefined`. */
async function findFile(
  drive: drive_v3.Drive,
  folderId: string,
  name: string,
): Promise<drive_v3.Schema$File | undefined> {
  const res = await drive.files.list({
    q: [
      `'${escapeDriveQueryValue(folderId)}' in parents`,
      `name = '${escapeDriveQueryValue(name)}'`,
      'trashed = false',
    ].join(' and '),
    fields: 'files(id,name)',
    pageSize: 10,
    corpora: 'allDrives',
    includeItemsFromAllDrives: true,
    ...SHARED,
  });
  return res.data.files?.[0];
}

/**
 * Lädt eine Datei in den Ordner. Gibt es dort schon eine gleichnamige — eine
 * frühere Archivierung desselben Einsatzes —, bekommt sie eine neue Version
 * statt einer zweiten Datei daneben. Drive behält die alte Version in der
 * Versionsgeschichte.
 */
export async function uploadToFolder(
  drive: drive_v3.Drive,
  folderId: string,
  name: string,
  data: Uint8Array,
  mimeType: string,
): Promise<UploadedDriveFile> {
  const media = { mimeType, body: Readable.from(Buffer.from(data)) };
  const fields = 'id,md5Checksum,size';
  const existing = await findFile(drive, folderId, name);
  const res = existing?.id
    ? await drive.files.update({ fileId: existing.id, media, fields, ...SHARED })
    : await drive.files.create({
        requestBody: { name, parents: [folderId], mimeType },
        media,
        fields,
        ...SHARED,
      });
  if (!res.data.id) throw new Error(`upload of ${name} returned no id`);
  return { id: res.data.id, md5Checksum: res.data.md5Checksum, size: res.data.size };
}

export async function getDriveFileInfo(
  drive: drive_v3.Drive,
  fileId: string,
): Promise<UploadedDriveFile & { trashed?: boolean | null }> {
  const res = await drive.files.get({
    fileId,
    fields: 'id,md5Checksum,size,trashed',
    ...SHARED,
  });
  return {
    id: res.data.id ?? fileId,
    md5Checksum: res.data.md5Checksum,
    size: res.data.size,
    trashed: res.data.trashed,
  };
}

export async function downloadDriveFile(
  drive: drive_v3.Drive,
  fileId: string,
): Promise<Uint8Array> {
  const res = await drive.files.get(
    { fileId, alt: 'media', ...SHARED },
    { responseType: 'arraybuffer' },
  );
  return new Uint8Array(res.data as ArrayBuffer);
}

export async function ensureSubfolder(
  drive: drive_v3.Drive,
  parentId: string,
  name: string,
): Promise<string> {
  return ensureFolder(drive, parentId, name);
}

/**
 * Verknüpfung auf den Foto-Ordner des Einsatzes. Die Fotos liegen schon im
 * Drive und bleiben beim Löschen des Einsatzes dort; eine Kopie verdoppelte
 * nur den Platz.
 */
export async function ensureShortcut(
  drive: drive_v3.Drive,
  folderId: string,
  name: string,
  targetId: string,
): Promise<void> {
  if (await findFile(drive, folderId, name)) return;
  await drive.files.create({
    requestBody: {
      name,
      parents: [folderId],
      mimeType: 'application/vnd.google-apps.shortcut',
      shortcutDetails: { targetId },
    },
    fields: 'id',
    ...SHARED,
  });
}

export function driveFolderUrl(folderId: string): string {
  return `https://drive.google.com/drive/folders/${folderId}`;
}

export function driveFileUrl(fileId: string): string {
  return `https://drive.google.com/file/d/${fileId}/view`;
}
