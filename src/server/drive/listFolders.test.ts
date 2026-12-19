import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { listDriveFolders } from './listFolders';

function fakeDrive() {
  return {
    drives: {
      list: vi.fn(async ({ pageToken }: { pageToken?: string }) =>
        pageToken
          ? { data: { drives: [{ id: 'd2', name: 'Archiv' }] } }
          : { data: { drives: [{ id: 'd1', name: 'Einsätze' }], nextPageToken: 'p2' } },
      ),
    },
    files: {
      list: vi.fn(async (_params: { q: string }) => ({
        data: {
          files: [
            { id: 'f2', name: 'Zweiter' },
            { id: 'f1', name: 'Erster' },
          ],
        },
      })),
    },
  };
}

describe('listDriveFolders', () => {
  it('liefert ohne Ordner die Shared Drives, über alle Seiten und sortiert', async () => {
    const drive = fakeDrive();
    const result = await listDriveFolders(undefined, drive as never);
    expect(result).toEqual([
      { id: 'd2', name: 'Archiv', kind: 'drive' },
      { id: 'd1', name: 'Einsätze', kind: 'drive' },
    ]);
    expect(drive.files.list).not.toHaveBeenCalled();
  });

  it('liefert die Unterordner eines Ordners, ohne Dateien und Papierkorb', async () => {
    const drive = fakeDrive();
    const result = await listDriveFolders('d1', drive as never);
    expect(result).toEqual([
      { id: 'f1', name: 'Erster', kind: 'folder' },
      { id: 'f2', name: 'Zweiter', kind: 'folder' },
    ]);
    const q = drive.files.list.mock.calls[0][0].q;
    expect(q).toContain("'d1' in parents");
    expect(q).toContain("mimeType = 'application/vnd.google-apps.folder'");
    expect(q).toContain('trashed = false');
  });

  it('lehnt eine ID mit Anführungszeichen ab, statt sie in die Abfrage zu setzen', async () => {
    const drive = fakeDrive();
    await expect(listDriveFolders("x' or name != '", drive as never)).rejects.toThrow();
    expect(drive.files.list).not.toHaveBeenCalled();
  });
});
