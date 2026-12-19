import { describe, expect, it } from 'vitest';
import { parseDriveFolderId } from './drive';

describe('parseDriveFolderId', () => {
  it('nimmt die ID aus einem Drive-Link', () => {
    expect(
      parseDriveFolderId('https://drive.google.com/drive/u/0/folders/1AbC-d_E?usp=sharing'),
    ).toBe('1AbC-d_E');
    expect(parseDriveFolderId('https://drive.google.com/open?id=1XyZ')).toBe('1XyZ');
  });

  it('lässt eine reine ID unverändert', () => {
    expect(parseDriveFolderId('  1AbCdEf  ')).toBe('1AbCdEf');
  });
});
