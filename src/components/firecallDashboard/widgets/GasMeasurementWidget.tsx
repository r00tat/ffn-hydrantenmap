'use client';

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import {
  alarmLevel,
  channelLabel,
  channelStateLabels,
  displayUnit,
  formatChannelValue,
  withoutStaleValues,
} from '../../../hooks/gasdetector/reading';
import useNow from '../../../hooks/useNow';
import GasDiaryButton from '../../pages/GasDiaryButton';
import Gasmessung from '../../pages/Gasmessung';
import { useGasDetector } from '../../providers/GasDetectorProvider';
import type { WidgetProps } from '../dashboardContext';
import { RecordedMeasurements, RecordingActions, useRecordedMeasurements } from '../measurementUi';

const LEVEL_COLOR = { none: 'success', warning: 'warning', alarm: 'error' } as const;

function GasSummary({ size }: WidgetProps) {
  const t = useTranslations('gasmessung');
  const { support, status, device, reading, error, failure, connect, disconnect } =
    useGasDetector();
  const now = useNow();
  const recorded = useRecordedMeasurements('gas');

  const busy = status !== 'idle' && status !== 'error';
  const current = busy && reading ? withoutStaleValues(reading, now) : null;
  const problem = failure ? t(`failure.${failure}`) : error;

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
      {current && (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
          {current.channels.map((channel) => (
            <Chip
              key={channel.id}
              // A missing value is no all-clear.
              color={
                channel.value === null && alarmLevel(channel) === 'none'
                  ? 'default'
                  : LEVEL_COLOR[alarmLevel(channel)]
              }
              label={[
                channelLabel(channel),
                formatChannelValue(channel),
                displayUnit(channel.unit),
                ...channelStateLabels(channel),
              ].join(' ')}
            />
          ))}
        </Box>
      )}
      {current?.deviceError && <Alert severity="error">{t('deviceError')}</Alert>}
      {current?.deviceWarning && <Alert severity="warning">{t('deviceWarning')}</Alert>}
      {support !== 'unsupported' && support !== 'appOutdated' && (
        <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
          {busy ? (
            <Button size="small" variant="outlined" onClick={() => void disconnect()}>
              {t(status === 'connected' ? 'disconnect' : 'cancel')}
            </Button>
          ) : (
            <Button
              size="small"
              variant="contained"
              disabled={support !== 'supported'}
              onClick={() => void connect()}
            >
              {t('connect')}
            </Button>
          )}
          <Typography variant="body2" color="text.secondary">
            {status === 'connected'
              ? t('connectedTo', { name: device?.name ?? '' })
              : t(`status.${status}`)}
          </Typography>
        </Box>
      )}
      {status === 'connecting' && <Typography variant="body2">{t('pairingHint')}</Typography>}
      {problem && (
        <Typography variant="body2" color="error">
          {problem}
        </Typography>
      )}
      {size === 'M' && (
        <>
          {(support === 'unsupported' || support === 'appOutdated') && (
            <Alert severity="info">{t(support)}</Alert>
          )}
          {current && (
            <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
              <GasDiaryButton />
              {current.batteryPct !== undefined && (
                <Chip
                  size="small"
                  color={current.batteryPct < 20 ? 'error' : 'default'}
                  label={t('battery', { percent: current.batteryPct })}
                />
              )}
            </Box>
          )}
          <Typography variant="caption" color="text.secondary">
            {t('safetyNotice')}
          </Typography>
        </>
      )}
      {(size === 'M' || !current) && (
        <Box>
          <RecordedMeasurements measurements={recorded} limit={size === 'S' ? 1 : undefined} />
        </Box>
      )}
    </Box>
  );
}

function GasPage() {
  const recorded = useRecordedMeasurements('gas');
  return (
    <>
      <Gasmessung embedded />
      <Box sx={{ mt: 2 }}>
        <RecordedMeasurements measurements={recorded} />
      </Box>
    </>
  );
}

/** Dräger X-am: own device live, those of others by their recorded points. */
export default function GasMeasurementWidget({ size }: WidgetProps) {
  return (
    <>
      <RecordingActions mode="gas" />
      {size === 'L' ? <GasPage /> : <GasSummary size={size} />}
    </>
  );
}
