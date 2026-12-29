'use client';

import NoteAddIcon from '@mui/icons-material/NoteAdd';
import Button from '@mui/material/Button';
import Tooltip from '@mui/material/Tooltip';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import { useFirecallId } from '../../hooks/useFirecall';
import useFirecallWriteAccess from '../../hooks/useFirecallWriteAccess';
import useNow from '../../hooks/useNow';
import type { Diary } from '../firebase/firestore';

// Loaded on the first tap: pulls in the item dialog with all element classes.
const MeasurementDiaryDialog = dynamic(
  () => import('./MeasurementDiaryDialog'),
  { ssr: false },
);

/**
 * Opens the dialog for a new diary entry, filled with the current readings.
 * They are frozen on the tap, together with the time and the firecall: a
 * firecall that becomes the current one meanwhile must not get them.
 */
export default function MeasurementDiaryButton({
  buildEntry,
}: {
  /** Entry with the readings at that time, `null` without a current reading. */
  buildEntry: (at: number) => Diary | null;
}) {
  const t = useTranslations('measurementDiary');
  const now = useNow();
  const firecallId = useFirecallId();
  const canWrite = useFirecallWriteAccess();
  const [frozen, setFrozen] = useState<{
    entry: Diary;
    firecallId: string;
  } | null>(null);

  const blocked =
    firecallId === 'unknown'
      ? 'noFirecall'
      : !canWrite
        ? 'readOnly'
        : !buildEntry(now)
          ? 'noReading'
          : null;

  return (
    <>
      <Tooltip title={t(blocked ?? 'tooltip')} describeChild>
        <span>
          <Button
            variant="outlined"
            startIcon={<NoteAddIcon />}
            disabled={blocked !== null}
            onClick={() => {
              // `now` can be a second old, the reading may just have expired.
              const entry = buildEntry(Date.now());
              if (entry) setFrozen({ entry, firecallId });
            }}
          >
            {t('button')}
          </Button>
        </span>
      </Tooltip>
      {frozen && (
        <MeasurementDiaryDialog
          entry={frozen.entry}
          firecallId={frozen.firecallId}
          onClose={() => setFrozen(null)}
        />
      )}
    </>
  );
}
