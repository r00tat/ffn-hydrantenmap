import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import {
  alarmLevel,
  channelLabel,
  channelStateLabels,
  displayUnit,
  formatChannelValue,
  withoutStaleValues,
} from '../../hooks/gasdetector/reading';
import useNow from '../../hooks/useNow';
import { useGasDetector } from '../providers/GasDetectorProvider';

const COLOR = { none: '#2e7d32', warning: '#ed6c02', alarm: '#d32f2f' };

/** Current values on the map while recording. */
export default function GasLiveWidget({ visible }: { visible: boolean }) {
  const t = useTranslations('gasmessung');
  const { reading } = useGasDetector();
  const now = useNow();
  if (!visible) return null;

  const channels = reading ? withoutStaleValues(reading, now).channels : [];
  const levels = channels.map(alarmLevel);
  const incomplete =
    channels.length === 0 || channels.some((c) => c.value === null);
  const color = levels.includes('alarm')
    ? COLOR.alarm
    : levels.includes('warning') || incomplete
      ? COLOR.warning
      : COLOR.none;

  return (
    <Box
      data-testid="gas-live-widget"
      sx={{
        position: 'absolute',
        bottom: 120,
        left: 80,
        bgcolor: color,
        color: '#fff',
        borderRadius: 1,
        px: 1.5,
        py: 0.75,
        boxShadow: 3,
        minWidth: 120,
      }}
    >
      {channels.length === 0 && (
        <Typography variant="subtitle2">{t('noConnection')}</Typography>
      )}
      {channels.map((c) => (
        <Typography
          key={c.id}
          variant="subtitle2"
          sx={{ lineHeight: 1.3, fontVariantNumeric: 'tabular-nums' }}
        >
          {[
            channelLabel(c),
            formatChannelValue(c),
            displayUnit(c.unit),
            ...channelStateLabels(c),
          ].join(' ')}
        </Typography>
      ))}
    </Box>
  );
}
