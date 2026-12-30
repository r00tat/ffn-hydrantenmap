'use client';

import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import { Box, Chip, IconButton, Tooltip, Typography } from '@mui/material';
import moment from 'moment';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Diary } from '../firebase/firestore';
import DeleteFirecallItemDialog from '../FirecallItems/DeleteFirecallItemDialog';
import FirecallItemUpdateDialog from '../FirecallItems/FirecallItemUpdateDialog';
import DiaryDoneButton from './DiaryDoneButton';

function getArtColor(art?: string): 'default' | 'primary' | 'warning' {
  switch (art) {
    case 'B':
      return 'primary';
    case 'F':
      return 'warning';
    default:
      return 'default';
  }
}

function getArtLabel(art?: string): string {
  switch (art) {
    case 'B':
      return 'B';
    case 'F':
      return 'F';
    case 'M':
    default:
      return 'M';
  }
}

function formatTime(datum: string): string {
  return moment(datum, 'DD.MM.YYYY HH:mm').format('HH:mm');
}

interface DiaryEntryRowProps {
  diary: Diary;
  isExpanded: boolean;
  onClick: () => void;
  canEdit: boolean;
}

/** One diary entry in a narrow list; a click opens the details. */
export default function DiaryEntryRow({ diary, isExpanded, onClick, canEdit }: DiaryEntryRowProps) {
  const t = useTranslations('common');
  const [showUpdateDialog, setShowUpdateDialog] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);

  const hasVonAn = diary.von || diary.an;

  return (
    <>
      <Box
        onClick={onClick}
        sx={{
          p: 1,
          cursor: 'pointer',
          borderRadius: 1,
          '&:hover': {
            backgroundColor: 'action.hover',
          },
          backgroundColor: isExpanded ? 'action.selected' : undefined,
        }}
      >
        {/* Header row */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Chip
            label={getArtLabel(diary.art)}
            color={getArtColor(diary.art)}
            size="small"
            sx={{
              minWidth: 24,
              height: 20,
              '& .MuiChip-label': { px: 0.5, fontSize: '0.7rem' },
            }}
          />
          <Typography variant="caption" color="text.secondary" sx={{ minWidth: 40 }}>
            {formatTime(diary.datum)}
          </Typography>
          <Typography
            variant="body2"
            sx={{
              flex: 1,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: isExpanded ? 'normal' : 'nowrap',
            }}
          >
            {diary.name}
          </Typography>
          {canEdit && (
            // Ticking an entry off does not open it.
            <Box onClick={(e) => e.stopPropagation()} sx={{ my: -0.5, flexShrink: 0 }}>
              <DiaryDoneButton diary={diary} />
            </Box>
          )}
        </Box>

        {/* Von -> An row */}
        {hasVonAn && (
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ ml: 4, display: 'block' }}
          >
            {diary.von} {diary.von && diary.an && '→'} {diary.an}
          </Typography>
        )}

        {/* Expanded details */}
        {isExpanded && (
          <Box sx={{ mt: 1.5, ml: 1 }}>
            {diary.beschreibung && (
              <Box sx={{ mb: 1 }}>
                <Typography variant="caption" color="text.secondary">
                  Beschreibung:
                </Typography>
                <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>
                  {diary.beschreibung}
                </Typography>
              </Box>
            )}

            {diary.erledigt && (
              <Typography variant="caption" color="text.secondary">
                Erledigt: {diary.erledigt}
              </Typography>
            )}

            {canEdit && (
              <Box sx={{ mt: 1, display: 'flex', gap: 1 }}>
                <Tooltip title={t('edit')}>
                  <IconButton
                    size="small"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowUpdateDialog(true);
                    }}
                  >
                    <EditIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
                <Tooltip title={t('delete')}>
                  <IconButton
                    size="small"
                    color="error"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowDeleteDialog(true);
                    }}
                  >
                    <DeleteIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
              </Box>
            )}
          </Box>
        )}
      </Box>

      {showUpdateDialog && (
        <FirecallItemUpdateDialog
          item={diary.original || diary}
          allowTypeChange={false}
          callback={() => setShowUpdateDialog(false)}
        />
      )}

      {showDeleteDialog && (
        <DeleteFirecallItemDialog
          item={diary.original || diary}
          callback={() => setShowDeleteDialog(false)}
        />
      )}
    </>
  );
}
