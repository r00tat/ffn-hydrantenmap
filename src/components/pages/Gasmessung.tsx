'use client';

import Battery5BarIcon from '@mui/icons-material/Battery5Bar';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { LineChart } from '@mui/x-charts/LineChart';
import { useLocale, useTranslations } from 'next-intl';
import { isSimulationAvailable } from '../../common/simulation';
import {
  AlarmLevel,
  alarmLevel,
  channelFieldKeys,
  channelLabel,
  channelStateLabels,
  displayUnit,
  formatChannelValue,
  withoutStaleValues,
} from '../../hooks/gasdetector/reading';
import {
  GasChannelReading,
  GasDetectorStatus,
} from '../../hooks/gasdetector/types';
import { updateDemo } from '../../hooks/gasdetector/demoDevice';
import useGasDemo from '../../hooks/gasdetector/useGasDemo';
import useNow from '../../hooks/useNow';
import { degreesToCompass } from '../../common/compass';
import { isWeatherCurrent } from '../../common/stationWeather';
import { GasSample, useGasDetector } from '../providers/GasDetectorProvider';
import { useGpsProvider } from '../providers/GpsProvider';
import MeasurementDiaryButton from './MeasurementDiaryButton';
import { buildGasDiaryEntry } from './measurementDiaryEntry';

const STATUS_COLOR: Record<
  GasDetectorStatus,
  'default' | 'success' | 'warning' | 'error'
> = {
  idle: 'default',
  scanning: 'warning',
  connecting: 'warning',
  connected: 'success',
  reconnecting: 'warning',
  error: 'error',
};

const LEVEL_COLOR: Record<AlarmLevel, string> = {
  none: 'divider',
  warning: 'warning.main',
  alarm: 'error.main',
};

function ChannelTile({
  channel,
  fieldKey,
  history,
}: {
  channel: GasChannelReading;
  fieldKey: string;
  history: GasSample[];
}) {
  const t = useTranslations('gasmessung');
  const level = alarmLevel(channel);
  const samples = history.filter((s) => fieldKey in s.values);
  const latest = samples.at(-1)?.t ?? 0;
  return (
    <Box
      data-testid={`gas-channel-${channel.id}`}
      data-level={level}
      sx={{
        p: 2,
        borderRadius: 2,
        border: '2px solid',
        borderColor: LEVEL_COLOR[level],
        minWidth: 0,
      }}
    >
      <Stack
        direction="row"
        spacing={1}
        sx={{ alignItems: 'center', flexWrap: 'wrap' }}
      >
        <Typography variant="h6">{channelLabel(channel)}</Typography>
        {channelStateLabels(channel).map((label) => (
          <Chip
            key={label}
            size="small"
            label={label}
            color={level === 'alarm' ? 'error' : 'warning'}
          />
        ))}
      </Stack>
      <Typography variant="h3" sx={{ fontVariantNumeric: 'tabular-nums' }}>
        {formatChannelValue(channel)}
        <Typography component="span" variant="h6" sx={{ ml: 0.5 }}>
          {displayUnit(channel.unit)}
        </Typography>
      </Typography>
      {channel.value === null && (
        <Typography variant="caption" color="text.secondary">
          {t('noValue')}
        </Typography>
      )}
      {samples.length > 1 && (
        <LineChart
          height={140}
          series={[
            // `null` leaves a gap: a missing value is not a zero.
            { data: samples.map((s) => s.values[fieldKey]), showMark: false },
          ]}
          xAxis={[
            {
              data: samples.map((s) => (s.t - latest) / 1000),
              label: t('seconds'),
              scaleType: 'linear',
            },
          ]}
        />
      )}
    </Box>
  );
}

export default function Gasmessung() {
  const t = useTranslations('gasmessung');
  const tSimulation = useTranslations('simulation');
  const tDiary = useTranslations('measurementDiary');
  const {
    support,
    status,
    device,
    reading,
    history,
    error,
    failure,
    connect,
    disconnect,
  } = useGasDetector();
  const { enabled: demo } = useGasDemo();
  const now = useNow();
  const locale = useLocale();
  const { weather } = useGpsProvider();
  const current = reading && withoutStaleValues(reading, now);
  const keys = current ? channelFieldKeys(current.channels) : [];
  const busy = status !== 'idle' && status !== 'error';

  return (
    <Stack spacing={2} sx={{ p: 2 }}>
      <Typography variant="h5">{t('title')}</Typography>
      <Alert severity="warning">{t('safetyNotice')}</Alert>
      {support === 'unsupported' && (
        <Alert severity="info">{t('unsupported')}</Alert>
      )}
      {support === 'appOutdated' && (
        <Alert severity="info">{t('appOutdated')}</Alert>
      )}

      <Stack
        direction="row"
        spacing={1}
        useFlexGap
        sx={{ alignItems: 'center', flexWrap: 'wrap' }}
      >
        <Chip
          color={STATUS_COLOR[status]}
          label={
            status === 'connected'
              ? t('connectedTo', { name: device?.name ?? '' })
              : t(`status.${status}`)
          }
        />
        {busy ? (
          <Button variant="outlined" onClick={() => void disconnect()}>
            {status === 'connected' ? t('disconnect') : t('cancel')}
          </Button>
        ) : (
          <Button
            variant="contained"
            disabled={support !== 'supported'}
            onClick={() => void connect()}
          >
            {t('connect')}
          </Button>
        )}
        {!busy && !demo && isSimulationAvailable() && (
          <Button onClick={() => updateDemo({ enabled: true, minimized: false })}>
            {tSimulation('start')}
          </Button>
        )}
        <MeasurementDiaryButton
          connected={status === 'connected'}
          buildEntry={(at) =>
            buildGasDiaryEntry(
              reading,
              device?.name || reading?.model || 'X-am',
              at,
              tDiary,
            )
          }
        />
        {current?.batteryPct !== undefined && (
          <Chip
            size="small"
            icon={<Battery5BarIcon />}
            label={t('battery', { percent: current.batteryPct })}
            color={current.batteryPct < 20 ? 'error' : 'default'}
          />
        )}
        {current?.serial && (
          <Typography variant="body2" color="text.secondary">
            {t('serial', { serial: current.serial })}
          </Typography>
        )}
      </Stack>

      {status === 'connecting' && (
        <Alert severity="info">{t('pairingHint')}</Alert>
      )}
      {failure && <Alert severity="error">{t(`failure.${failure}`)}</Alert>}
      {error && <Alert severity="error">{error}</Alert>}
      {current?.deviceError && (
        <Alert severity="error">{t('deviceError')}</Alert>
      )}
      {current?.deviceWarning && (
        <Alert severity="warning">{t('deviceWarning')}</Alert>
      )}

      {current ? (
        <Box
          sx={{
            display: 'grid',
            gap: 2,
            gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
          }}
        >
          {current.channels.map((c, i) => (
            <ChannelTile
              key={c.id}
              channel={c}
              fieldKey={keys[i]}
              history={history}
            />
          ))}
        </Box>
      ) : (
        <Typography color="text.secondary">{t('noData')}</Typography>
      )}
      {current && weather && isWeatherCurrent(weather, now) && (
        <Box>
          <Typography>
            {[
              weather.windSpeed !== null &&
                t('weather.wind', {
                  speed: weather.windSpeed,
                  direction: degreesToCompass(weather.windDirection, locale),
                }),
              weather.temperature !== null &&
                t('weather.temperature', { value: weather.temperature }),
              weather.humidity !== null &&
                t('weather.humidity', { value: weather.humidity }),
            ]
              .filter(Boolean)
              .join(' · ')}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t('weather.source', {
              source: weather.source,
              time: new Date(weather.time).toLocaleTimeString(locale, {
                hour: '2-digit',
                minute: '2-digit',
              }),
            })}
          </Typography>
        </Box>
      )}
      <Typography variant="body2" color="text.secondary">
        {t('recordHint')}
      </Typography>
    </Stack>
  );
}
