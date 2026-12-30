'use client';

import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { useLocale, useTranslations } from 'next-intl';
import type { RoadEventKind, RoadEventWithPath } from '../../../common/roadEvents';

export const ROAD_EVENT_COLORS: Record<RoadEventKind, string> = {
  closure: '#d32f2f',
  restriction: '#ef6c00',
  incident: '#b08800',
};

/**
 * One traffic report with its source. The text must stay as it is and be shown
 * in full (licence terms, docs/verkehrsmeldungen.md).
 */
export default function RoadEventDetails({ event }: { event: RoadEventWithPath }) {
  const t = useTranslations('roadEvents');
  const locale = useLocale();
  const format = (value?: string) => {
    if (!value) return undefined;
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? undefined
      : date.toLocaleString(locale, {
          dateStyle: 'short',
          timeStyle: 'short',
        });
  };
  const start = format(event.start);
  const end = format(event.end);
  const title = [event.road, event.roadName].filter(Boolean).join(' ');

  return (
    <Box>
      <Typography variant="caption" sx={{ color: ROAD_EVENT_COLORS[event.kind], fontWeight: 700 }}>
        {t(`kind.${event.kind}`)}
      </Typography>
      {title && (
        <Typography variant="subtitle2" component="div">
          {title}
        </Typography>
      )}
      {event.direction && (
        <Typography variant="body2" component="div">
          {event.direction}
        </Typography>
      )}
      {event.description && (
        <Typography variant="body2" component="div" sx={{ mt: 0.5, whiteSpace: 'pre-line' }}>
          {event.description}
        </Typography>
      )}
      {(start || end) && (
        <Typography variant="body2" component="div" sx={{ mt: 0.5 }}>
          {start && end
            ? t('timeRange', { start, end })
            : start
              ? t('since', { start })
              : t('until', { end: end ?? '' })}
        </Typography>
      )}
      {event.url && /^https:\/\//.test(event.url) && (
        <Typography variant="body2" component="div" sx={{ mt: 0.5 }}>
          <a href={event.url} target="_blank" rel="noopener noreferrer">
            {t('details')}
          </a>
        </Typography>
      )}
      {event.approximate && (
        <Typography variant="caption" component="div" sx={{ mt: 0.5, color: 'text.secondary' }}>
          {t('approximate')}
        </Typography>
      )}
      <Typography variant="caption" component="div" sx={{ mt: 0.5, color: 'text.secondary' }}>
        {t(`source.${event.source}`)}
      </Typography>
    </Box>
  );
}
