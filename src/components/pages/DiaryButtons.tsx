'use client';

import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import DeleteFirecallItemDialog from '../FirecallItems/DeleteFirecallItemDialog';
import FirecallItemUpdateDialog from '../FirecallItems/FirecallItemUpdateDialog';
import { Diary } from '../firebase/firestore';
import { diaryForEdit } from './diaryRow';

/**
 * Bearbeiten und Löschen eines Tagebucheintrags.
 *
 * Abgeleitete Einträge („… alarmiert / eingetroffen / abgerückt") sind kein
 * eigenes Dokument, sondern entstehen aus den Zeitfeldern eines Fahrzeugs
 * oder einer Einheit. Der Stift öffnet dort deshalb den Dialog des
 * Einsatzmittels; einen Löschknopf gibt es bewusst nicht, er löschte das
 * ganze Fahrzeug.
 */
export default function DiaryButtons({ diary }: { diary: Diary }) {
  const t = useTranslations('tagebuch');
  const [displayUpdateDialog, setDisplayUpdateDialog] = useState(false);
  const [deleteDialog, setDeleteDialog] = useState(false);

  const source = !diary.editable ? diary.original : undefined;
  if (!diary.editable && !source) return null;

  return (
    <>
      <Tooltip
        title={
          source
            ? t('editSource', { name: source.name })
            : t('editEntry', { name: diary.name })
        }
      >
        <IconButton
          size="small"
          onClick={(e) => {
            e.stopPropagation();
            setDisplayUpdateDialog(true);
          }}
        >
          <EditIcon fontSize="small" />
        </IconButton>
      </Tooltip>
      {!source && (
        <Tooltip title={t('deleteEntry', { name: diary.name })}>
          <IconButton
            size="small"
            color="warning"
            onClick={(e) => {
              e.stopPropagation();
              setDeleteDialog(true);
            }}
          >
            <DeleteIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      )}
      {/* Keeps the pencils of all rows in one column. */}
      {source && <Box sx={{ width: 30 }} />}
      {displayUpdateDialog && (
        <FirecallItemUpdateDialog
          allowTypeChange={false}
          item={source ?? diaryForEdit(diary)}
          callback={() => {
            setDisplayUpdateDialog(false);
          }}
        />
      )}

      {deleteDialog && (
        <DeleteFirecallItemDialog
          item={diary.original || diary}
          callback={() => {
            setDeleteDialog(false);
          }}
        />
      )}
    </>
  );
}
