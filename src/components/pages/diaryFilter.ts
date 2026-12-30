import { Diary } from '../firebase/firestore';

/**
 * Whether an entry still waits for something: a command or a question without
 * a done mark.
 *
 * Messages do not count. Teams, alarms and measurements write their entries as
 * messages, and nobody ticks those — they would bury the orders in the list.
 */
export function isOpenDiary(diary: Diary): boolean {
  return (
    !!diary.editable &&
    !diary.erledigt &&
    (diary.art === 'B' || diary.art === 'F')
  );
}

export interface DiaryFilter {
  search: string;
  onlyOpen: boolean;
}

/** All words must occur, in any of the fields shown. */
export function filterDiaries(
  diaries: Diary[],
  { search, onlyOpen }: DiaryFilter,
): Diary[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0 && !onlyOpen) return diaries;
  return diaries.filter((diary) => {
    if (onlyOpen && !isOpenDiary(diary)) return false;
    const text = [
      diary.nummer,
      diary.datum,
      diary.von,
      diary.an,
      diary.name,
      diary.beschreibung,
    ]
      .join(' ')
      .toLowerCase();
    return words.every((word) => text.includes(word));
  });
}
