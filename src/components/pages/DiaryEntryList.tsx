'use client';

import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { Diary } from '../firebase/firestore';
import DiaryEntryRow from './DiaryEntryRow';
import { groupDiariesByDay } from './diaryRow';

interface DiaryEntryListProps {
  /** Sorted entries with formatted times, as `useDiaryEntries` returns them. */
  diaries: Diary[];
  canEdit: boolean;
}

/** Diary entries as a narrow timeline, grouped by day. */
export default function DiaryEntryList({ diaries, canEdit }: DiaryEntryListProps) {
  const t = useTranslations('tagebuch');

  return (
    <>
      {groupDiariesByDay(diaries).map(({ day, diaries: entries }) => (
        <Box key={day}>
          <Typography
            variant="caption"
            component="div"
            color="text.secondary"
            sx={{ px: 1, pt: 0.5, fontWeight: 600 }}
          >
            {day === 'today' || day === 'yesterday' ? t(day) : day}
          </Typography>
          {entries.map((diary) => (
            <DiaryEntryRow key={diary.id} diary={diary} canEdit={canEdit} />
          ))}
        </Box>
      ))}
    </>
  );
}
