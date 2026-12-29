'use client';

import NoteAddIcon from '@mui/icons-material/NoteAdd';
import Button from '@mui/material/Button';
import Tooltip from '@mui/material/Tooltip';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { useFirecallId } from '../../hooks/useFirecall';
import useFirecallWriteAccess from '../../hooks/useFirecallWriteAccess';
import useNow from '../../hooks/useNow';
import type { Diary } from '../firebase/firestore';
import { usePositionContext } from '../providers/PositionProvider';
import { withMeasuringPosition } from './measurementDiaryEntry';

// Loaded on the first tap: pulls in the item dialog with all element classes.
const MeasurementDiaryDialog = dynamic(
  () => import('./MeasurementDiaryDialog'),
  { ssr: false },
);

/**
 * Opens the dialog for a new diary entry, filled with the current readings and
 * the position. They are frozen on the tap, together with the time and the
 * firecall: a firecall that becomes the current one meanwhile must not get them.
 */
export default function MeasurementDiaryButton({
  buildEntry,
  connected,
}: {
  /** Entry with the readings at that time, `null` without a current reading. */
  buildEntry: (at: number) => Diary | null;
  /** Whether a measuring device is connected. */
  connected: boolean;
}) {
  const t = useTranslations('measurementDiary');
  const now = useNow();
  const firecallId = useFirecallId();
  const canWrite = useFirecallWriteAccess();
  const [, , location, enableTracking] = usePositionContext();
  const [frozen, setFrozen] = useState<{
    entry: Diary;
    firecallId: string;
  } | null>(null);

  // Ahead of the tap, a fix takes a few seconds. Not before a device is
  // connected: the page alone must not ask for the location permission.
  const needsPosition = connected && canWrite && firecallId !== 'unknown';
  useEffect(() => {
    if (needsPosition) enableTracking();
  }, [needsPosition, enableTracking]);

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
              const at = Date.now();
              const entry = buildEntry(at);
              if (!entry) return;
              setFrozen({
                entry: withMeasuringPosition(entry, location, at, t),
                firecallId,
              });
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
