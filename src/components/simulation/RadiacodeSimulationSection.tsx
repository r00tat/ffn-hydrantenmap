'use client';

import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import FormControlLabel from '@mui/material/FormControlLabel';
import Slider from '@mui/material/Slider';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { formatDoseRate } from '../../common/doseFormat';
import {
  DEMO_SOURCES,
  radiacodeDemo,
  useRadiacodeDemo,
} from '../../hooks/radiacode/radiacodeDemo';
import { useRadiacode } from '../providers/RadiacodeProvider';

export default function RadiacodeSimulationSection() {
  const t = useTranslations('simulation');
  const tDevice = useTranslations('radiacode');
  const demo = useRadiacodeDemo();
  const { status, connect, disconnect } = useRadiacode();
  const active = ['connected', 'connecting', 'reconnecting'].includes(status);
  const rate = formatDoseRate(demo.doseRate);
  return (
    <>
      <Stack direction="row" spacing={1} sx={{ mb: 1, flexWrap: 'wrap' }} useFlexGap>
        {DEMO_SOURCES.map((source) => (
          <Chip
            key={source}
            size="small"
            color={demo.source === source ? 'primary' : 'default'}
            label={source === 'background' ? t('radiacode.background') : source}
            onClick={() => radiacodeDemo.update({ source })}
          />
        ))}
        <Button
          size="small"
          sx={{ ml: 'auto' }}
          variant={active ? 'outlined' : 'contained'}
          onClick={() => void (active ? disconnect() : connect())}
        >
          {tDevice(active ? 'disconnect' : 'connect')}
        </Button>
      </Stack>
      <Typography variant="body2">
        {t('radiacode.doseRate')} {rate.value} {rate.unit}
      </Typography>
      {/* Logarithmic: from background to 10 mSv/h on one slider. */}
      <Slider
        size="small"
        aria-label={t('radiacode.doseRate')}
        min={-1.3}
        max={4}
        step={0.05}
        value={Math.log10(demo.doseRate)}
        onChange={(_, value) =>
          radiacodeDemo.update({ doseRate: 10 ** (value as number) })
        }
      />
      <Typography variant="body2">
        {t('batteryValue', { percent: demo.battery })}
      </Typography>
      <Slider
        size="small"
        aria-label={t('battery')}
        value={demo.battery}
        onChange={(_, value) =>
          radiacodeDemo.update({ battery: value as number })
        }
      />
      <FormControlLabel
        control={
          <Switch
            size="small"
            checked={demo.inRange}
            onChange={(_, inRange) => radiacodeDemo.update({ inRange })}
          />
        }
        label={t('inRange')}
      />
    </>
  );
}
