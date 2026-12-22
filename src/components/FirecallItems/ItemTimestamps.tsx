import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { formatTimestamp, parseTimestamp } from '../../common/time-format';

interface ItemTimestampsProps {
  item: { created?: string; datum?: string; updatedAt?: string };
}

/** When an existing item (marker, measuring point) was created and changed. */
export default function ItemTimestamps({ item }: ItemTimestampsProps) {
  const t = useTranslations('firecallItem');
  // Items from imports and old versions only carry `datum`.
  const created = parseTimestamp(item.created) ?? parseTimestamp(item.datum);
  const updated = parseTimestamp(item.updatedAt);
  if (!created && !updated) return null;
  return (
    <Typography
      variant="body2"
      color="text.secondary"
      component="div"
      sx={{ mt: 2 }}
    >
      {created && (
        <div>{t('createdAt', { time: formatTimestamp(created.toDate()) })}</div>
      )}
      {updated && (
        <div>{t('updatedAt', { time: formatTimestamp(updated.toDate()) })}</div>
      )}
    </Typography>
  );
}
