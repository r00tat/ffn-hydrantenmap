import moment from 'moment';
import { dateFormat, dateTimeFormat, parseTimestamp } from '../../common/time-format';
import { Diary } from '../firebase/firestore';
import { isOpenDiary } from './diaryFilter';

const isWordChar = (char?: string) => !!char && /[\p{L}\p{N}]/u.test(char);

/** Whether the text contains the name as a whole, not as part of a word. */
function mentions(text: string, name: string): boolean {
  const haystack = text.toLowerCase();
  const needle = name.toLowerCase();
  let index = haystack.indexOf(needle);
  while (index >= 0) {
    if (!isWordChar(haystack[index - 1]) && !isWordChar(haystack[index + needle.length])) {
      return true;
    }
    index = haystack.indexOf(needle, index + 1);
  }
  return false;
}

function joinFromTo(from?: string, to?: string): string {
  return [from, to && `→ ${to}`].filter(Boolean).join(' ');
}

/** Sender and receiver, both in full. */
export function diaryFullFromTo(diary: Diary): string {
  return joinFromTo(diary.von?.trim(), diary.an?.trim());
}

/** Sender and receiver without the names the title already contains. */
export function diaryFromTo(diary: Diary): string {
  const unlessInTitle = (name?: string) => {
    const trimmed = name?.trim();
    return trimmed && !mentions(diary.name ?? '', trimmed) ? trimmed : undefined;
  };
  return joinFromTo(unlessInTitle(diary.von), unlessInTitle(diary.an));
}

/**
 * The description as running text for the closed entry. Lines that only repeat
 * the sender or receiver are left out: team entries start with their unit.
 */
export function diaryPreview(diary: Diary): string {
  const known = [diary.von, diary.an].map((name) => name?.trim().toLowerCase());
  return (diary.beschreibung ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !known.includes(line.toLowerCase()))
    .join(' · ');
}

/**
 * The stored entry for the edit dialog, with the number the list shows. The
 * stored number is missing on generated entries and goes stale when an earlier
 * entry is added, as the list counts in order of time.
 */
export function diaryForEdit(diary: Diary): Diary {
  const stored = (diary.original as Diary | undefined) ?? diary;
  return { ...stored, nummer: diary.nummer ?? stored.nummer };
}

/** Colour of the left edge: waits for something, done, or neither. */
export function diaryAccent(diary: Diary): 'open' | 'done' | undefined {
  if (diary.erledigt) return 'done';
  return isOpenDiary(diary) ? 'open' : undefined;
}

/** Time of the done mark, with the date when it is not the day of the entry. */
export function diaryDoneTime(diary: Diary): string {
  const done = parseTimestamp(diary.erledigt);
  if (!done?.isValid()) return '';
  const sameDay = done.isSame(moment(diary.datum, dateTimeFormat), 'day');
  return done.format(sameDay ? 'HH:mm' : 'DD.MM. HH:mm');
}

/** `today`, `yesterday` or the date of a formatted diary time. */
export function diaryDay(datum: string, now: Date = new Date()): string {
  const day = moment(datum, dateTimeFormat);
  if (day.isSame(now, 'day')) return 'today';
  if (day.isSame(moment(now).subtract(1, 'day'), 'day')) return 'yesterday';
  return day.format(dateFormat);
}

export interface DiaryDayGroup {
  day: string;
  diaries: Diary[];
}

/** Splits sorted entries at each change of day and keeps their order. */
export function groupDiariesByDay(diaries: Diary[], now: Date = new Date()): DiaryDayGroup[] {
  const groups: DiaryDayGroup[] = [];
  for (const diary of diaries) {
    const day = diaryDay(diary.datum, now);
    const last = groups[groups.length - 1];
    if (last?.day === day) last.diaries.push(diary);
    else groups.push({ day, diaries: [diary] });
  }
  return groups;
}
