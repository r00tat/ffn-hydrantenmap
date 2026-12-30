'use client';

import PauseIcon from '@mui/icons-material/Pause';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import RadioButtonCheckedIcon from '@mui/icons-material/RadioButtonChecked';
import StopIcon from '@mui/icons-material/Stop';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Typography from '@mui/material/Typography';
import { useFormatter, useTranslations } from 'next-intl';
import { useMemo, type ReactNode } from 'react';
import { doseRateLevel, formatDoseRate, LEVEL_COLOR } from '../../common/doseFormat';
import { latestMeasurements, type RecordedMeasurement } from '../../common/latestMeasurements';
import { useFirecallLayers } from '../../hooks/useFirecallLayers';
import { useFirecallItems } from '../firebase/firestoreHooks';
import useRecordingControl from '../Map/useRecordingControl';
import { useDashboard } from './dashboardContext';
import { ActionIcon, WidgetActions, WidgetEmpty, WidgetList, WidgetRow } from './widgetUi';

const ROWS = 6;

/** Records the readings on the map, as the button there. */
export function RecordingActions({ mode }: { mode: 'gas' | 'radiacode' }) {
  const t = useTranslations('firecallDashboard.measurement');
  const tRecording = useTranslations('recording');
  const { canWrite } = useDashboard();
  const { isRecording, isPaused, canPause, tracks, isPositionPending, toggle, togglePause, dialog } =
    useRecordingControl(mode);
  if (!canWrite) return null;
  return (
    <>
      <WidgetActions>
        {tracks[mode] && (
          <Chip
            size="small"
            color={isPaused ? 'default' : 'error'}
            label={t(isPaused ? 'paused' : 'recording')}
          />
        )}
        {isRecording && canPause && (
          <ActionIcon
            label={tRecording(isPaused ? 'resume' : 'pause')}
            onClick={() => void togglePause()}
          >
            {isPaused ? <PlayArrowIcon /> : <PauseIcon />}
          </ActionIcon>
        )}
        <ActionIcon
          color={isRecording ? 'error' : 'primary'}
          // Also stops a recording of the other device, as on the map.
          label={t(isRecording ? 'stop' : isPositionPending ? 'waitingForPosition' : 'start')}
          onClick={toggle}
        >
          {isRecording ? <StopIcon /> : <RadioButtonCheckedIcon />}
        </ActionIcon>
      </WidgetActions>
      {dialog}
    </>
  );
}

export function useRecordedMeasurements(layerType: 'gas' | 'radiacode'): RecordedMeasurement[] {
  const items = useFirecallItems();
  const layers = useFirecallLayers();
  return useMemo(() => latestMeasurements(items, layers, layerType), [items, layers, layerType]);
}

/** Dose rate with a dot in the color of its level. */
export function DoseRate({ value }: { value: number }) {
  const rate = formatDoseRate(value);
  return (
    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 1 }}>
      <Box
        component="span"
        data-dose-level={doseRateLevel(value)}
        sx={{
          width: 12,
          height: 12,
          borderRadius: '50%',
          bgcolor: LEVEL_COLOR[doseRateLevel(value)],
          flexShrink: 0,
        }}
      />
      {rate.value} {rate.unit}
    </Box>
  );
}

function measuredValue({ name, fieldData }: RecordedMeasurement): ReactNode {
  const { dosisleistung } = fieldData;
  return typeof dosisleistung === 'number' ? <DoseRate value={dosisleistung} /> : name;
}

/**
 * Last recorded point per device. Always with date and time: an old value must
 * not look like a current one.
 */
export function RecordedMeasurements({
  measurements,
  limit = ROWS,
}: {
  measurements: RecordedMeasurement[];
  limit?: number;
}) {
  const t = useTranslations('firecallDashboard.measurement');
  const format = useFormatter();
  if (measurements.length === 0) return <WidgetEmpty>{t('noneRecorded')}</WidgetEmpty>;
  return (
    <>
      <Typography variant="caption" color="text.secondary" component="div">
        {t('lastRecorded')}
      </Typography>
      <WidgetList>
        {measurements.slice(0, limit).map((m) => {
          const status = m.fieldData.status;
          return (
            <WidgetRow
              key={m.id}
              primary={measuredValue(m)}
              secondary={[
                format.dateTime(m.at, {
                  day: '2-digit',
                  month: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                }),
                m.device ?? m.layerName,
              ].join(' · ')}
              actions={
                typeof status === 'string' && status !== 'OK' ? (
                  <Chip size="small" color="warning" label={status} />
                ) : undefined
              }
            />
          );
        })}
      </WidgetList>
    </>
  );
}
