'use client';

import CloseIcon from '@mui/icons-material/Close';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ScienceIcon from '@mui/icons-material/Science';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import Paper from '@mui/material/Paper';
import Slider from '@mui/material/Slider';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { PointerEvent, useRef, useState } from 'react';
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

const LEVEL_COLOR: Record<AlarmLevel, 'success' | 'warning' | 'error'> = {
  none: 'success',
  warning: 'warning',
  alarm: 'error',
};

/** Controls the simulated gas detector; stays open when the page changes. */
export default function GasDemoPanel() {
  const t = useTranslations('gasmessung');
  const demo = useGasDemo();
  const { status, connect, disconnect } = useGasDetector();
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  if (!demo.enabled) return null;

  const { channels } = demoReading(demo, 0);
  const levels = channels.map(alarmLevel);
  const worst: AlarmLevel = levels.includes('alarm')
    ? 'alarm'
    : levels.includes('warning')
      ? 'warning'
      : 'none';
  const active = status !== 'idle' && status !== 'error';
  const position = {
    position: 'fixed',
    top: 80,
    right: 72,
    // Below dialogs, above the map and its controls.
    zIndex: (theme: { zIndex: { modal: number } }) => theme.zIndex.modal - 1,
    '@media print': { display: 'none' },
  } as const;
  const style = { transform: `translate(${offset.x}px, ${offset.y}px)` };

  if (demo.minimized) {
    return (
      <Chip
        icon={<ScienceIcon />}
        color={LEVEL_COLOR[worst]}
        label={t('demo.title')}
        aria-label={t('demo.expand')}
        onClick={() => updateDemo({ minimized: false })}
        sx={{ ...position, boxShadow: 3 }}
        style={style}
      />
    );
  }

  const startDrag = (e: PointerEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    dragRef.current = { x: e.clientX - offset.x, y: e.clientY - offset.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const drag = (e: PointerEvent<HTMLElement>) => {
    const start = dragRef.current;
    if (!start) return;
    // Keep the header reachable: never above the window.
    setOffset({ x: e.clientX - start.x, y: Math.max(-72, e.clientY - start.y) });
  };
  const endDrag = () => {
    dragRef.current = null;
  };

  return (
    <Paper
      elevation={6}
      role="region"
      aria-label={t('demo.title')}
      sx={{
        ...position,
        width: 300,
        maxWidth: 'calc(100vw - 88px)',
        maxHeight: 'calc(100dvh - 96px)',
        overflowY: 'auto',
      }}
      style={style}
    >
      <Stack
        direction="row"
        onPointerDown={startDrag}
        onPointerMove={drag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        sx={{
          alignItems: 'center',
          pl: 2,
          pr: 0.5,
          py: 0.5,
          cursor: 'move',
          touchAction: 'none',
          userSelect: 'none',
          bgcolor: 'action.hover',
        }}
      >
        <ScienceIcon fontSize="small" sx={{ mr: 1 }} />
        <Typography variant="subtitle2" sx={{ flex: 1 }}>
          {t('demo.title')}
        </Typography>
        <Tooltip title={t('demo.minimize')}>
          <IconButton size="small" onClick={() => updateDemo({ minimized: true })}>
            <ExpandMoreIcon />
          </IconButton>
        </Tooltip>
        <Tooltip title={t('demo.stop')}>
          <IconButton size="small" onClick={() => updateDemo({ enabled: false })}>
            <CloseIcon />
          </IconButton>
        </Tooltip>
      </Stack>

      <Box sx={{ px: 2, py: 1 }}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1 }}>
          <Typography variant="body2" sx={{ flex: 1 }}>
            {t(`status.${status}`)}
          </Typography>
          <Button
            size="small"
            variant={active ? 'outlined' : 'contained'}
            onClick={() => void (active ? disconnect() : connect())}
          >
            {t(active ? 'disconnect' : 'connect')}
          </Button>
        </Stack>
        <Stack direction="row" spacing={1} sx={{ mb: 1 }}>
          {(Object.keys(DEMO_PRESETS) as (keyof typeof DEMO_PRESETS)[]).map((key) => (
            <Chip
              key={key}
              size="small"
              variant="outlined"
              label={t(`demo.preset.${key}`)}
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
                    color={LEVEL_COLOR[levels[i]]}
                  />
                ))}
                <Tooltip title={t('demo.sensorOn')}>
                  <Switch
                    size="small"
                    checked={channel.value !== null}
                    onChange={(_, on) => setValue(on ? sensor.calm : null)}
                    slotProps={{
                      input: { 'aria-label': `${label}: ${t('demo.sensorOn')}` },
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
          {t('battery', { percent: demo.battery })}
        </Typography>
        <Slider
          size="small"
          aria-label={t('demo.battery')}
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
          label={t('demo.inRange')}
        />
        <FormControlLabel
          control={
            <Switch
              size="small"
              checked={demo.deviceError}
              onChange={(_, deviceError) => updateDemo({ deviceError })}
            />
          }
          label={t('demo.deviceError')}
        />
      </Box>
    </Paper>
  );
}
