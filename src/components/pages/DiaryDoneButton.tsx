'use client';

import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';
import IconButton from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import { useTranslations } from 'next-intl';
import useFirecallItemUpdate from '../../hooks/useFirecallItemUpdate';
import { Diary } from '../firebase/firestore';
import { isOpenDiary } from './diaryFilter';

/**
 * Marks an entry as done with one click, or takes the mark back. Entries
 * derived from a vehicle or unit are no documents and have no mark.
 */
export default function DiaryDoneButton({ diary }: { diary: Diary }) {
  const t = useTranslations('tagebuch');
  const updateItem = useFirecallItemUpdate();
  // The stored document: `diary` itself carries formatted times.
  const stored = diary.editable ? (diary.original as Diary | undefined) : undefined;
  if (!stored?.id) return null;

  const done = !!stored.erledigt;
  const label = done
    ? t('markOpen', { name: diary.name })
    : t('markDone', { name: diary.name });
  return (
    <Tooltip title={label}>
      <IconButton
        size="small"
        aria-label={label}
        aria-pressed={done}
        color={done ? 'success' : isOpenDiary(diary) ? 'warning' : 'default'}
        onClick={() => {
          // The update replaces the document and drops empty fields. It shows
          // its own message on an error.
          updateItem(
            { ...stored, erledigt: done ? '' : new Date().toISOString() } as Diary,
            stored,
          ).catch(() => undefined);
        }}
      >
        {done ? (
          <CheckCircleIcon fontSize="small" />
        ) : (
          <RadioButtonUncheckedIcon fontSize="small" />
        )}
      </IconButton>
    </Tooltip>
  );
}
