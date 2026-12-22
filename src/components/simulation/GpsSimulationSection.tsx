'use client';

import StopIcon from '@mui/icons-material/Stop';
import NavigationIcon from '@mui/icons-material/Navigation';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Slider from '@mui/material/Slider';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import {
  updatePositionSimulation,
  usePositionSimulation,
} from '../../hooks/positionSimulation';
import { mapPosition } from '../../hooks/useMapPosition';

// Laid out like a compass, `null` is the stop button in the middle.
const DIRECTIONS = [
  ['nw', 315], ['n', 0], ['ne', 45],
  ['w', 270], null, ['e', 90],
  ['sw', 225], ['s', 180], ['se', 135],
] as const;

export default function GpsSimulationSection() {
  const t = useTranslations('simulation');
  const sim = usePositionSimulation();
  return (
    <>
      <Typography variant="body2" sx={{ fontVariantNumeric: 'tabular-nums' }}>
        {sim.lat.toFixed(6)}, {sim.lng.toFixed(6)}
      </Typography>
      <Typography variant="caption" color="text.secondary">
        {t('gps.dragHint')}
      </Typography>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 40px)',
          justifyContent: 'center',
          my: 1,
        }}
      >
        {DIRECTIONS.map((direction) =>
          direction ? (
            <IconButton
              key={direction[0]}
              aria-label={t(`gps.direction.${direction[0]}`)}
              color={
                sim.moving && sim.heading === direction[1] ? 'primary' : 'default'
              }
              onClick={() =>
                updatePositionSimulation({ heading: direction[1], moving: true })
              }
            >
              <NavigationIcon style={{ transform: `rotate(${direction[1]}deg)` }} />
            </IconButton>
          ) : (
            <IconButton
              key="stop"
              aria-label={t('gps.stop')}
              color={sim.moving ? 'error' : 'default'}
              onClick={() => updatePositionSimulation({ moving: false })}
            >
              <StopIcon />
            </IconButton>
          ),
        )}
      </Box>
      <Typography variant="body2">
        {t('gps.speedValue', { speed: sim.speedKmh })}
      </Typography>
      <Slider
        size="small"
        aria-label={t('gps.speed')}
        min={1}
        max={100}
        value={sim.speedKmh}
        onChange={(_, value) =>
          updatePositionSimulation({ speedKmh: value as number })
        }
      />
      <Typography variant="body2">
        {t('gps.accuracyValue', { meters: sim.accuracy })}
      </Typography>
      <Slider
        size="small"
        aria-label={t('gps.accuracy')}
        min={1}
        max={100}
        value={sim.accuracy}
        onChange={(_, value) =>
          updatePositionSimulation({ accuracy: value as number })
        }
      />
      <Button
        size="small"
        onClick={() =>
          updatePositionSimulation({ lat: mapPosition.lat, lng: mapPosition.lng })
        }
      >
        {t('gps.toMapCenter')}
      </Button>
    </>
  );
}
