import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const drive = vi.hoisted(() => ({
  files: { get: vi.fn() },
  drives: { get: vi.fn() },
}));
vi.mock('./driveClient', () => ({ driveClient: () => drive }));

import { inspectDriveFolder } from './inspectFolder';

const FOLDER = 'application/vnd.google-apps.folder';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('inspectDriveFolder', () => {
  it('liefert Ordner- und Drive-Namen', async () => {
    drive.files.get.mockResolvedValue({
      data: { id: 'f1', name: 'Archiv', mimeType: FOLDER, driveId: 'd1' },
    });
    drive.drives.get.mockResolvedValue({ data: { name: 'Feuerwehr' } });
    await expect(inspectDriveFolder('f1')).resolves.toEqual({
      success: true,
      folderName: 'Archiv',
      driveName: 'Feuerwehr',
      inSharedDrive: true,
    });
  });

  it('akzeptiert einen nur einzeln geteilten Ordner, auch wenn das Drive verborgen bleibt', async () => {
    drive.files.get.mockResolvedValue({
      data: { id: 'f1', name: 'Archiv', mimeType: FOLDER, driveId: 'd1' },
    });
    drive.drives.get.mockRejectedValue(new Error('Shared drive not found'));
    await expect(inspectDriveFolder('f1')).resolves.toEqual({
      success: true,
      folderName: 'Archiv',
      driveName: undefined,
      inSharedDrive: true,
    });
  });

  it('kennzeichnet einen Ordner in „Meine Ablage"', async () => {
    drive.files.get.mockResolvedValue({ data: { id: 'f1', name: 'Privat', mimeType: FOLDER } });
    const result = await inspectDriveFolder('f1');
    expect(result.inSharedDrive).toBe(false);
    expect(drive.drives.get).not.toHaveBeenCalled();
  });
});
