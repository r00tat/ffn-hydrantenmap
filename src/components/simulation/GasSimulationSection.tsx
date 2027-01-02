'use client';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import FormControlLabel from '@mui/material/FormControlLabel';
import Slider from '@mui/material/Slider';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import {
  DEMO_PRESETS,
  DEMO_SENSORS,
  demoReading,
  updateDemo,
} from '../../hooks/gasdetector/demoDevice';
import {
  AlarmLevel,
  alarmLevel,
  channelLabel,
  channelStateLabels,
  displayUnit,
  formatChannelValue,
} from '../../hooks/gasdetector/reading';
import useGasDemo from '../../hooks/gasdetector/useGasDemo';
import { useGasDetector } from '../providers/GasDetectorProvider';

export const LEVEL_COLOR: Record<AlarmLevel, 'success' | 'warning' | 'error'> = {
  none: 'success',
  warning: 'warning',
  alarm: 'error',
};

export default function GasSimulationSection() {
  const t = useTranslations('simulation');
  const tGas = useTranslations('gasmessung');
  const demo = useGasDemo();
  const { support, status, connect, disconnect } = useGasDetector();
  const { channels } = demoReading(demo, 0);
  const active = status !== 'idle' && status !== 'error';

  return (
    <>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1 }}>
        <Typography variant="body2" sx={{ flex: 1 }}>
          {tGas(`status.${status}`)}
        </Typography>
        <Button
          size="small"
          variant={active ? 'outlined' : 'contained'}
          // Until the adapter is loaded a click would do nothing.
          disabled={support === null}
          onClick={() => void (active ? disconnect() : connect())}
        >
          {tGas(active ? 'disconnect' : 'connect')}
        </Button>
      </Stack>
      <Stack direction="row" spacing={1} sx={{ mb: 1 }}>
        {(Object.keys(DEMO_PRESETS) as (keyof typeof DEMO_PRESETS)[]).map((key) => (
          <Chip
            key={key}
            size="small"
            variant="outlined"
            label={t(`gas.preset.${key}`)}
            onClick={() => updateDemo({ values: DEMO_PRESETS[key] })}
          />
        ))}
      </Stack>

      {DEMO_SENSORS.map((sensor, i) => {
        const channel = channels[i];
        const label = channelLabel(channel);
        const setValue = (value: number | null) =>
          updateDemo({ values: { ...demo.values, [sensor.gas]: value } });
        return (
          <Box key={sensor.gas}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <Typography variant="body2" sx={{ flex: 1 }}>
                {label} {formatChannelValue(channel)} {displayUnit(sensor.unit)}
              </Typography>
              {channelStateLabels(channel).map((stateLabel) => (
                <Chip
                  key={stateLabel}
                  size="small"
                  label={stateLabel}
                  color={LEVEL_COLOR[alarmLevel(channel)]}
                />
              ))}
              <Tooltip title={t('gas.sensorOn')}>
                <Switch
                  size="small"
                  checked={channel.value !== null}
                  onChange={(_, on) => setValue(on ? sensor.calm : null)}
                  slotProps={{
                    input: { 'aria-label': `${label}: ${t('gas.sensorOn')}` },
                  }}
                />
              </Tooltip>
            </Stack>
            <Slider
              size="small"
              aria-label={label}
              min={0}
              max={sensor.max}
              step={sensor.step}
              disabled={channel.value === null}
              value={channel.value ?? 0}
              onChange={(_, value) => setValue(value as number)}
            />
          </Box>
        );
      })}

      <Typography variant="body2">
        {t('batteryValue', { percent: demo.battery })}
      </Typography>
      <Slider
        size="small"
        aria-label={t('battery')}
        value={demo.battery}
        onChange={(_, value) => updateDemo({ battery: value as number })}
      />
      <FormControlLabel
        control={
          <Switch
            size="small"
            checked={demo.inRange}
            onChange={(_, inRange) => updateDemo({ inRange })}
          />
        }
        label={t('inRange')}
      />
      <FormControlLabel
        control={
          <Switch
            size="small"
            checked={demo.deviceError}
            onChange={(_, deviceError) => updateDemo({ deviceError })}
          />
        }
        label={t('gas.deviceError')}
      />
    </>
  );
}
