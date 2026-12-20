import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('../firebase/admin', () => ({ firestore: {} }));
vi.mock('../firebase/storageBucket', () => ({ getDefaultStorageBucket: vi.fn() }));

import { storagePathFromUrl } from './adminBackupSource';
import { attachmentFileName, toPlain } from './firecallBackup';

describe('toPlain', () => {
  it('schreibt Zeitstempel wie der Browser-Export', () => {
    const ts = { seconds: 5, nanoseconds: 7, toDate: () => new Date(5000) };
    expect(toPlain({ a: ts, b: [ts], c: 'x' })).toEqual({
      a: { seconds: 5, nanoseconds: 7 },
      b: [{ seconds: 5, nanoseconds: 7 }],
      c: 'x',
    });
  });
});

describe('storagePathFromUrl', () => {
  it('versteht gs://, Download-URL und nackten Pfad', () => {
    expect(storagePathFromUrl('gs://bucket/firecall/a/files/x.jpg')).toBe('firecall/a/files/x.jpg');
    expect(
      storagePathFromUrl(
        'https://firebasestorage.googleapis.com/v0/b/bucket/o/firecall%2Fa%2Ffiles%2Fx%20y.jpg?alt=media&token=t',
      ),
    ).toBe('firecall/a/files/x y.jpg');
    expect(storagePathFromUrl('/firecall/a/files/x.jpg')).toBe('firecall/a/files/x.jpg');
  });
});

describe('attachmentFileName', () => {
  it('nimmt den Dateinamen ohne UUID-Präfix', () => {
    expect(
      attachmentFileName('gs://b/firecall/a/files/0b1c2d3e-4f50-4a61-8b72-9c8d7e6f5a4b-Plan.pdf'),
    ).toBe('Plan.pdf');
    expect(
      attachmentFileName(
        'https://x/v0/b/b/o/firecall%2Fa%2Ffiles%2F0b1c2d3e-4f50-4a61-8b72-9c8d7e6f5a4b-Plan.pdf?alt=media',
      ),
    ).toBe('Plan.pdf');
  });
});
