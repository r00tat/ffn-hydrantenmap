import { describe, expect, it } from 'vitest';
import { pickArchiveFolder } from './archiveFolderPick';

describe('pickArchiveFolder', () => {
  it('nimmt den Ordner, der schon diesem Einsatz gehört — auch unter anderem Namen', () => {
    expect(
      pickArchiveFolder(
        [
          { id: 'a', name: '2024-10-25_test', firecallId: 'fc-other' },
          { id: 'b', name: '2024-10-25_test (2)', firecallId: 'fc1' },
        ],
        '2024-10-25_test',
        'fc1',
      ),
    ).toEqual({ id: 'b' });
  });

  it('weicht bei gleichem Namen eines anderen Einsatzes auf „(2)" aus', () => {
    expect(
      pickArchiveFolder(
        [{ id: 'a', name: '2024-10-25_test', firecallId: 'fc-other' }],
        '2024-10-25_test',
        'fc1',
      ),
    ).toEqual({ name: '2024-10-25_test (2)' });
  });

  it('hält einen Ordner ohne Kennung für belegt und überschreibt ihn nicht', () => {
    expect(
      pickArchiveFolder(
        [
          { id: 'a', name: '2024-10-25_test' },
          { id: 'b', name: '2024-10-25_test (2)', firecallId: 'fc-other' },
        ],
        '2024-10-25_test',
        'fc1',
      ),
    ).toEqual({ name: '2024-10-25_test (3)' });
  });

  it('legt unter dem eigentlichen Namen an, wenn er frei ist', () => {
    expect(pickArchiveFolder([], '2024-10-25_test', 'fc1')).toEqual({
      name: '2024-10-25_test',
    });
  });
});
