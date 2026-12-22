'use client';

import ScienceIcon from '@mui/icons-material/Science';
import Box from '@mui/material/Box';
import Fab from '@mui/material/Fab';
import Tooltip from '@mui/material/Tooltip';
import { useTranslations } from 'next-intl';
import { isSimulationAvailable } from '../../common/simulation';
import { updateDemo } from '../../hooks/gasdetector/demoDevice';
import useGasDemo from '../../hooks/gasdetector/useGasDemo';
import { useRadiacodeDemo } from '../../hooks/radiacode/radiacodeDemo';
import {
  updatePositionSimulation,
  usePositionSimulation,
} from '../../hooks/positionSimulation';
import { mapPosition } from '../../hooks/useMapPosition';

/** Starts the simulation on the map at its center; only in dev. */
export default function SimulationFab() {
  const t = useTranslations('simulation');
  const gas = useGasDemo();
  const gps = usePositionSimulation();
  const radiacode = useRadiacodeDemo();
  const open = gas.enabled || gps.enabled || radiacode.enabled;
  if (open || !isSimulationAvailable()) return null;
  return (
    <Box
      sx={{
        position: 'absolute',
        bottom: 208,
        left: 16,
        '@media print': { display: 'none' },
      }}
    >
      <Tooltip title={t('startGps')}>
        <Fab
          size="small"
          aria-label={t('startGps')}
          onClick={() => {
            updateDemo({ minimized: false });
            updatePositionSimulation({
              enabled: true,
              lat: mapPosition.lat,
              lng: mapPosition.lng,
            });
          }}
        >
          <ScienceIcon />
        </Fab>
      </Tooltip>
    </Box>
  );
}
