'use client';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { STALE_AFTER_MS } from '../../../hooks/gasdetector/reading';
import useNow from '../../../hooks/useNow';
import Dosimetrie from '../../pages/Dosimetrie';
import { useRadiacodeStatusLabel } from '../../pages/RadiacodeConnectionControls';
import RadiationDiaryButton from '../../pages/RadiationDiaryButton';
import { useRadiacode } from '../../providers/RadiacodeProvider';
import type { WidgetProps } from '../dashboardContext';
import {
  DoseRate,
  RecordedMeasurements,
  RecordingActions,
  useRecordedMeasurements,
} from '../measurementUi';
import { Metric } from '../widgetUi';

function RadiationSummary({ size }: WidgetProps) {
  const t = useTranslations('radiacode');
  const statusLabel = useRadiacodeStatusLabel();
  const { status, device, measurement, error, connect, disconnect } = useRadiacode();
  const now = useNow();
  const recorded = useRecordedMeasurements('radiacode');

  const connected = status === 'connected';
  // Same limit as for the diary entry; an older value is not the current one.
  const current =
    connected && measurement && now - measurement.timestamp <= STALE_AFTER_MS ? measurement : null;
  const connecting = status === 'connecting' || status === 'reconnecting';

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
      {connected && (
        <Metric
          value={current ? <DoseRate value={current.dosisleistung} /> : '–'}
          label={current ? `${Math.round(current.cps)} cps` : t('doseRate')}
        />
      )}
      <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
        {connected || connecting ? (
          <Button size="small" variant="outlined" onClick={() => void disconnect()}>
            {t(connected ? 'disconnect' : 'cancelConnect')}
          </Button>
        ) : (
          <Button
            size="small"
            variant="contained"
            disabled={status === 'scanning'}
            onClick={() => void connect()}
          >
            {t('connect')}
          </Button>
        )}
        {status === 'unavailable' && (
          // The native service keeps trying in the background until then.
          <Button size="small" variant="outlined" onClick={() => void disconnect()}>
            {t('disconnect')}
          </Button>
        )}
        <Typography variant="body2" color="text.secondary">
          {statusLabel(status, device)}
        </Typography>
      </Box>
      {error && (
        <Typography variant="body2" color="error">
          {error}
        </Typography>
      )}
      {size === 'M' && connected && (
        <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
          <RadiationDiaryButton />
          {current?.chargePct !== undefined && (
            <Chip
              size="small"
              color={current.chargePct < 20 ? 'error' : 'default'}
              label={`${t('battery')} ${Math.round(current.chargePct)} %`}
            />
          )}
        </Box>
      )}
      {(size === 'M' || !connected) && (
        <Box>
          <RecordedMeasurements measurements={recorded} limit={size === 'S' ? 1 : undefined} />
        </Box>
      )}
    </Box>
  );
}

function RadiationPage() {
  const recorded = useRecordedMeasurements('radiacode');
  return (
    <>
      <Dosimetrie embedded />
      <Box sx={{ mt: 2 }}>
        <RecordedMeasurements measurements={recorded} />
      </Box>
    </>
  );
}

/** Radiacode: own device live, those of others by their recorded points. */
export default function RadiationMeasurementWidget({ size }: WidgetProps) {
  return (
    <>
      <RecordingActions mode="radiacode" />
      {size === 'L' ? <RadiationPage /> : <RadiationSummary size={size} />}
    </>
  );
}
