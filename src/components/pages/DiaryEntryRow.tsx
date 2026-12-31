'use client';

import { Box, Typography } from '@mui/material';
import moment from 'moment';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Diary } from '../firebase/firestore';
import FirecallItemUpdateDialog from '../FirecallItems/FirecallItemUpdateDialog';
import DiaryDoneButton from './DiaryDoneButton';
import DiaryDoneTime from './DiaryDoneTime';
import {
  diaryAccent,
  diaryForEdit,
  diaryFromTo,
  diaryFullFromTo,
  diaryPreview,
} from './diaryRow';

const TYPE_COLORS = {
  M: { bgcolor: 'action.selected', color: 'text.primary' },
  B: { bgcolor: 'primary.main', color: 'primary.contrastText' },
  F: { bgcolor: 'warning.main', color: 'warning.contrastText' },
} as const;

/** Lines of the description in a closed entry; the rest shows when opened. */
const PREVIEW_LINES = 3;

const clamp = (lines: number) => ({
  display: '-webkit-box',
  WebkitBoxOrient: 'vertical',
  WebkitLineClamp: lines,
  overflow: 'hidden',
});

function formatTime(datum: string): string {
  return moment(datum, 'DD.MM.YYYY HH:mm').format('HH:mm');
}

interface DiaryEntryRowProps {
  diary: Diary;
  canEdit: boolean;
}

/**
 * One diary entry in a narrow list. A click opens the edit dialog, which also
 * deletes; without write access it shows the whole text instead.
 */
export default function DiaryEntryRow({ diary, canEdit }: DiaryEntryRowProps) {
  const t = useTranslations('tagebuch');
  const [isOpen, setIsOpen] = useState(false);

  const isExpanded = isOpen && !canEdit;
  const art = diary.art ?? 'M';
  const fromTo = isExpanded ? diaryFullFromTo(diary) : diaryFromTo(diary);
  const description = isExpanded ? diary.beschreibung : diaryPreview(diary);
  const accent = diaryAccent(diary);

  return (
    <>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'flex-start',
          borderRadius: 1,
          '&:hover': { backgroundColor: 'action.hover' },
          // A straight bar of its own: an inset shadow follows the round
          // corners and runs into the one of the next entry.
          ...(accent && {
            position: 'relative',
            '&::before': {
              content: '""',
              position: 'absolute',
              left: 0,
              top: 6,
              bottom: 6,
              width: 4,
              borderRadius: '2px',
              bgcolor: accent === 'done' ? 'success.main' : 'warning.main',
            },
          }),
        }}
      >
        {/* The done button is a sibling: a button must not contain another. */}
        <Box
          role="button"
          tabIndex={0}
          aria-haspopup={canEdit ? 'dialog' : undefined}
          aria-expanded={canEdit ? undefined : isExpanded}
          onClick={() => setIsOpen(!isOpen)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setIsOpen(!isOpen);
            }
          }}
          sx={{
            flex: 1,
            minWidth: 0,
            p: 1,
            display: 'flex',
            alignItems: 'flex-start',
            gap: 1,
            cursor: 'pointer',
            borderRadius: 1,
          }}
        >
          <Typography
            variant="body2"
            sx={{ flexShrink: 0, ml: 0.5, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}
          >
            {formatTime(diary.datum)}
          </Typography>
          <Box
            component="span"
            role="img"
            aria-label={t(`type.${art}`)}
            title={t(`type.${art}`)}
            sx={{
              ...TYPE_COLORS[art],
              flexShrink: 0,
              width: 20,
              height: 20,
              borderRadius: 0.5,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '0.75rem',
              fontWeight: 700,
            }}
          >
            {art}
          </Box>

          <Box sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
            <Typography
              variant="body2"
              sx={{ fontWeight: 500, ...(isExpanded ? {} : clamp(2)) }}
            >
              {diary.name}
            </Typography>
            {fromTo && (
              <Typography variant="caption" component="div" color="text.secondary">
                {fromTo}
              </Typography>
            )}
            {description && (
              <Typography
                variant="caption"
                component="div"
                color="text.secondary"
                sx={isExpanded ? { whiteSpace: 'pre-wrap' } : clamp(PREVIEW_LINES)}
              >
                {description}
              </Typography>
            )}
          </Box>
        </Box>

        <Box sx={{ flexShrink: 0, py: 0.5, pr: 0.5 }}>
          {canEdit ? (
            <DiaryDoneButton diary={diary} />
          ) : (
            diary.erledigt && (
              <DiaryDoneTime diary={diary} label={t('doneAt', { time: diary.erledigt })} />
            )
          )}
        </Box>
      </Box>

      {isOpen && canEdit && (
        <FirecallItemUpdateDialog
          item={diaryForEdit(diary)}
          allowTypeChange={false}
          callback={() => setIsOpen(false)}
        />
      )}
    </>
  );
}
