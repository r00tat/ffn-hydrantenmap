'use client';

import CloseIcon from '@mui/icons-material/Close';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ScienceIcon from '@mui/icons-material/Science';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { PointerEvent, useRef, useState } from 'react';
import { demoReading, updateDemo } from '../../hooks/gasdetector/demoDevice';
import { AlarmLevel, alarmLevel } from '../../hooks/gasdetector/reading';
import useGasDemo from '../../hooks/gasdetector/useGasDemo';
import {
  radiacodeDemo,
  useRadiacodeDemo,
} from '../../hooks/radiacode/radiacodeDemo';
import {
  updatePositionSimulation,
  usePositionSimulation,
} from '../../hooks/positionSimulation';
import { mapPosition } from '../../hooks/useMapPosition';
import GasSimulationSection, { LEVEL_COLOR } from './GasSimulationSection';
import GpsSimulationSection from './GpsSimulationSection';
import RadiacodeSimulationSection from './RadiacodeSimulationSection';

function SectionSwitch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <FormControlLabel
      control={
        <Switch
          size="small"
          checked={checked}
          onChange={(_, value) => onChange(value)}
        />
      }
      label={label}
      slotProps={{ typography: { variant: 'subtitle2' } }}
    />
  );
}

/**
 * Controls the simulated position and devices. Lives in AppProviders, so it
 * stays open when the page changes; open while at least one of them is on.
 */
export default function SimulationPanel() {
  const t = useTranslations('simulation');
  const demo = useGasDemo();
  const gps = usePositionSimulation();
  const radiacode = useRadiacodeDemo();
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  if (!demo.enabled && !gps.enabled && !radiacode.enabled) return null;

  const levels = demo.enabled
    ? demoReading(demo, 0).channels.map(alarmLevel)
    : [];
  const worst: AlarmLevel = levels.includes('alarm')
    ? 'alarm'
    : levels.includes('warning')
      ? 'warning'
      : 'none';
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
        label={t('title')}
        aria-label={t('expand')}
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
      aria-label={t('title')}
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
          {t('title')}
        </Typography>
        <Tooltip title={t('minimize')}>
          <IconButton size="small" onClick={() => updateDemo({ minimized: true })}>
            <ExpandMoreIcon />
          </IconButton>
        </Tooltip>
        <Tooltip title={t('stop')}>
          <IconButton size="small" onClick={() => {
              updateDemo({ enabled: false });
              updatePositionSimulation({ enabled: false });
              radiacodeDemo.update({ enabled: false });
            }}>
            <CloseIcon />
          </IconButton>
        </Tooltip>
      </Stack>

      <Box sx={{ px: 2, py: 1 }}>
        <SectionSwitch
          label={t('gps.title')}
          checked={gps.enabled}
          onChange={(enabled) =>
            updatePositionSimulation(
              enabled
                ? { enabled, lat: mapPosition.lat, lng: mapPosition.lng }
                : { enabled },
            )
          }
        />
        {gps.enabled && <GpsSimulationSection />}
        <Divider sx={{ my: 1 }} />
        <SectionSwitch
          label={t('gas.title')}
          checked={demo.enabled}
          onChange={(enabled) => updateDemo({ enabled })}
        />
        {demo.enabled && <GasSimulationSection />}
        <Divider sx={{ my: 1 }} />
        <SectionSwitch
          label={t('radiacode.title')}
          checked={radiacode.enabled}
          onChange={(enabled) => radiacodeDemo.update({ enabled })}
        />
        {radiacode.enabled && <RadiacodeSimulationSection />}
      </Box>
    </Paper>
  );
}
