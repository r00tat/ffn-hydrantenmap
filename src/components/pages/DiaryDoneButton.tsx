'use client';

import CheckCircleOutlinedIcon from '@mui/icons-material/CheckCircleOutlined';
import ButtonBase from '@mui/material/ButtonBase';
import IconButton from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import { useTranslations } from 'next-intl';
import useFirecallItemUpdate from '../../hooks/useFirecallItemUpdate';
import { Diary } from '../firebase/firestore';
import DiaryDoneTime from './DiaryDoneTime';
import { isOpenDiary } from './diaryFilter';

/**
 * Marks an entry as done with one click. A done one shows its time, and a click
 * on that takes the mark back. Entries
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
  const toggle = () => {
    // The update replaces the document and drops empty fields. It shows
    // its own message on an error.
    updateItem(
      { ...stored, erledigt: done ? '' : new Date().toISOString() } as Diary,
      stored,
    ).catch(() => undefined);
  };

  if (done) {
    return (
      <Tooltip title={`${t('doneAt', { time: diary.erledigt ?? '' })} · ${label}`}>
        <ButtonBase
          aria-label={label}
          onClick={toggle}
          sx={{ borderRadius: 1, px: 0.75, minHeight: 30, '&:hover': { bgcolor: 'action.hover' } }}
        >
          <DiaryDoneTime diary={diary} />
        </ButtonBase>
      </Tooltip>
    );
  }
  return (
    <Tooltip title={label}>
      <IconButton
        size="small"
        aria-label={label}
        color={isOpenDiary(diary) ? 'warning' : 'default'}
        onClick={toggle}
      >
        <CheckCircleOutlinedIcon fontSize="small" />
      </IconButton>
    </Tooltip>
  );
}
