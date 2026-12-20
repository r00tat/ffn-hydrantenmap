import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import type { drive_v3 } from '@googleapis/drive';
import { ensureFirecallArchiveFolder } from './driveArchive';

const FOLDER = 'application/vnd.google-apps.folder';

function fakeDrive(options: {
  children?: { id: string; name: string; appProperties?: Record<string, string> }[];
  previous?: Record<string, unknown>;
}) {
  const files = {
    list: vi.fn(async () => ({ data: { files: options.children ?? [] } })),
    get: vi.fn(async () => {
      if (!options.previous) throw new Error('404');
      return { data: options.previous };
    }),
    update: vi.fn(async () => ({ data: {} })),
    create: vi.fn(async () => ({ data: { id: 'new' } })),
  };
  return { drive: { files } as unknown as drive_v3.Drive, files };
}

describe('ensureFirecallArchiveFolder', () => {
  it('legt bei einem gleichnamigen Ordner eines anderen Einsatzes „(2)" mit Kennung an', async () => {
    const { drive, files } = fakeDrive({
      children: [{ id: 'a', name: '2024-10-25_test', appProperties: { firecallId: 'other' } }],
    });

    expect(await ensureFirecallArchiveFolder(drive, 'year', '2024-10-25_test', 'fc1')).toBe('new');
    expect(files.create).toHaveBeenCalledWith(
      expect.objectContaining({
        requestBody: expect.objectContaining({
          name: '2024-10-25_test (2)',
          parents: ['year'],
          appProperties: { firecallId: 'fc1' },
        }),
      }),
    );
  });

  it('nimmt den Ordner der letzten Archivierung wieder und kennzeichnet ihn', async () => {
    const { drive, files } = fakeDrive({
      previous: { id: 'old', mimeType: FOLDER, parents: ['year'], trashed: false },
    });

    expect(await ensureFirecallArchiveFolder(drive, 'year', 'umbenannt', 'fc1', 'old')).toBe('old');
    expect(files.update).toHaveBeenCalledWith(
      expect.objectContaining({
        fileId: 'old',
        requestBody: { appProperties: { firecallId: 'fc1' } },
      }),
    );
    expect(files.create).not.toHaveBeenCalled();
  });

  it('nimmt den früheren Ordner nicht, wenn er einem anderen Einsatz gehört', async () => {
    const { drive, files } = fakeDrive({
      previous: {
        id: 'old',
        mimeType: FOLDER,
        parents: ['year'],
        appProperties: { firecallId: 'other' },
      },
      children: [{ id: 'old', name: '2024-10-25_test', appProperties: { firecallId: 'other' } }],
    });

    expect(await ensureFirecallArchiveFolder(drive, 'year', '2024-10-25_test', 'fc1', 'old')).toBe(
      'new',
    );
    expect(files.update).not.toHaveBeenCalled();
  });

  it('nimmt den früheren Ordner nicht, wenn jetzt ein anderer Zielordner gewählt ist', async () => {
    const { drive } = fakeDrive({
      previous: { id: 'old', mimeType: FOLDER, parents: ['anderswo'] },
    });

    expect(await ensureFirecallArchiveFolder(drive, 'year', 'x', 'fc1', 'old')).toBe('new');
  });
});
