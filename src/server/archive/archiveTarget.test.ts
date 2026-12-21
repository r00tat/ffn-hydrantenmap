import { describe, expect, it } from 'vitest';
import { resolveArchiveTarget } from './archiveTarget';

describe('resolveArchiveTarget', () => {
  it('puts the firecall folder directly into a chosen folder', () => {
    expect(resolveArchiveTarget({ chosen: 'own', groupDefault: 'std', fallback: 'fb' })).toEqual({
      folderId: 'own',
      yearFolder: false,
      needsCheck: true,
    });
  });

  it('uses the default folder of the group under a year folder', () => {
    expect(resolveArchiveTarget({ groupDefault: 'std', fallback: 'fb' })).toEqual({
      folderId: 'std',
      yearFolder: true,
      needsCheck: false,
    });
  });

  it('falls back to the folder shown in the dialog when the group has none', () => {
    expect(resolveArchiveTarget({ fallback: 'fb' })).toEqual({
      folderId: 'fb',
      yearFolder: true,
      needsCheck: true,
    });
  });

  it('returns nothing without any folder', () => {
    expect(resolveArchiveTarget({ chosen: '', groupDefault: undefined })).toBeUndefined();
  });
});
