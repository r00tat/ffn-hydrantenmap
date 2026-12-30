import { describe, expect, it } from 'vitest';
import { Diary } from '../firebase/firestore';
import { filterDiaries, isOpenDiary } from './diaryFilter';

const entry = (over: Partial<Diary>): Diary => ({
  type: 'diary',
  datum: '30.12.2026 10:00:00',
  name: 'x',
  art: 'B',
  editable: true,
  ...over,
});

describe('isOpenDiary', () => {
  it.each([
    ['command', entry({ art: 'B' }), true],
    ['question', entry({ art: 'F' }), true],
    ['message', entry({ art: 'M' }), false],
    ['done command', entry({ erledigt: '30.12.2026 10:05:00' }), false],
    ['entry derived from a vehicle', entry({ editable: false }), false],
  ])('%s', (_, diary, expected) => {
    expect(isOpenDiary(diary)).toBe(expected);
  });
});

describe('filterDiaries', () => {
  const water = entry({ nummer: 1, name: 'Wasser marsch', an: 'TLF' });
  const status = entry({ nummer: 2, name: 'Lage', beschreibung: 'Wasser reicht', art: 'M' });
  const all = [water, status];

  it('returns everything without a filter', () => {
    expect(filterDiaries(all, { search: ' ', onlyOpen: false })).toBe(all);
  });
  it('finds words in any field, whatever the case', () => {
    expect(filterDiaries(all, { search: 'wasser', onlyOpen: false })).toEqual(all);
    expect(filterDiaries(all, { search: 'tlf WASSER', onlyOpen: false })).toEqual([water]);
  });
  it('combines search and open entries', () => {
    expect(filterDiaries(all, { search: 'wasser', onlyOpen: true })).toEqual([water]);
  });
});
