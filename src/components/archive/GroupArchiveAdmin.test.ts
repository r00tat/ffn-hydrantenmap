import { describe, expect, it, vi } from 'vitest';

vi.mock('./archiveActions', () => ({}));
vi.mock('../../hooks/useFirebaseLogin', () => ({ default: () => ({ myGroups: [] }) }));

import { parseFolderId } from './GroupArchiveAdmin';

describe('parseFolderId', () => {
  it('nimmt die ID aus einem Drive-Link', () => {
    expect(
      parseFolderId('https://drive.google.com/drive/u/0/folders/1AbC-d_E?usp=sharing'),
    ).toBe('1AbC-d_E');
    expect(parseFolderId('https://drive.google.com/open?id=1XyZ')).toBe('1XyZ');
  });

  it('lässt eine reine ID unverändert', () => {
    expect(parseFolderId('  1AbCdEf  ')).toBe('1AbCdEf');
  });
});
