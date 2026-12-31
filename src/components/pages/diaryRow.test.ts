import { describe, expect, it } from 'vitest';
import { Diary } from '../firebase/firestore';
import { diaryAccent, diaryDay, diaryDoneTime, diaryForEdit, diaryFromTo, diaryPreview, groupDiariesByDay } from './diaryRow';

const diary = (over: Partial<Diary>): Diary => ({
  id: 'd',
  type: 'diary',
  name: 'Entry',
  datum: '31.12.2026 00:17:00',
  ...over,
});

describe('diaryFromTo', () => {
  it('shows sender and receiver', () => {
    expect(diaryFromTo(diary({ von: 'EL', an: 'RLFA' }))).toBe('EL → RLFA');
  });

  it('leaves out what the title already says', () => {
    const name = 'Trupp 4 zurück bei RLFA 3000/100';
    expect(diaryFromTo(diary({ name, von: 'Trupp 4', an: 'RLFA 3000/100' }))).toBe('');
    expect(diaryFromTo(diary({ name, von: 'Trupp 4', an: 'EL' }))).toBe('→ EL');
    expect(diaryFromTo(diary({ name, von: 'EL', an: 'Trupp 4' }))).toBe('EL');
  });

  it('does not mistake a part of a word or number for the name', () => {
    expect(diaryFromTo(diary({ name: 'Melder ausgelöst', von: 'EL' }))).toBe('EL');
    expect(diaryFromTo(diary({ name: 'Trupp 41 am Ziel', von: 'Trupp 4' }))).toBe('Trupp 4');
  });
});

describe('diaryPreview', () => {
  it('joins the lines and leaves out a repeated sender or receiver', () => {
    const beschreibung = 'RLFA\nKeller\n\nDruck: 240 bar';
    expect(diaryPreview(diary({ an: 'RLFA', beschreibung }))).toBe('Keller · Druck: 240 bar');
    expect(diaryPreview(diary({}))).toBe('');
  });
});

describe('diaryForEdit', () => {
  it('opens the stored entry with the number of the list', () => {
    const stored = diary({ datum: '2026-12-30T23:17:00.000Z' });
    const shown = diary({ nummer: 7, original: stored });
    expect(diaryForEdit(shown)).toEqual({ ...stored, nummer: 7 });
    expect(diaryForEdit({ ...shown, original: { ...stored, nummer: 1 } as Diary }).nummer).toBe(7);
  });
});

describe('diaryAccent', () => {
  it('marks open orders and questions and everything done, not messages', () => {
    expect(diaryAccent(diary({ editable: true, art: 'B' }))).toBe('open');
    expect(diaryAccent(diary({ editable: true, art: 'M' }))).toBeUndefined();
    expect(diaryAccent(diary({ editable: true, art: 'M', erledigt: '31.12.2026 01:00:00' }))).toBe(
      'done',
    );
  });
});

describe('diaryDoneTime', () => {
  it('adds the date only on another day than the entry', () => {
    expect(diaryDoneTime(diary({ erledigt: '31.12.2026 17:53:10' }))).toBe('17:53');
    expect(diaryDoneTime(diary({ erledigt: '01.01.2027 00:05:00' }))).toBe('01.01. 00:05');
    expect(diaryDoneTime(diary({}))).toBe('');
  });
});

describe('diaryDay', () => {
  const now = new Date(2026, 11, 31, 8, 0);
  it('names today and yesterday, otherwise the date', () => {
    expect(diaryDay('31.12.2026 00:17:00', now)).toBe('today');
    expect(diaryDay('30.12.2026 23:59:00', now)).toBe('yesterday');
    expect(diaryDay('29.12.2026 12:00:00', now)).toBe('29.12.2026');
  });
});

describe('groupDiariesByDay', () => {
  it('starts a group at the change of day and keeps the order', () => {
    const groups = groupDiariesByDay([
      diary({ id: 'a' }),
      diary({ id: 'b', datum: '31.12.2026 00:16:00' }),
      diary({ id: 'c', datum: '30.12.2026 21:37:00' }),
    ]);
    expect(groups.map((g) => g.diaries.map((d) => d.id))).toEqual([['a', 'b'], ['c']]);
  });
});
