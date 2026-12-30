'use client';

import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import type { WidgetSize } from '../../common/firecallDashboard';
import { useTimeOfDay, WidgetEmpty, WidgetList, WidgetMore, WidgetRow } from './widgetUi';

const ROWS_M = 4;

export interface DocumentEntry {
  id?: string;
  datum?: string;
  name: string;
  von?: string;
  an?: string;
}

/** Newest entries of the business log, newest first. */
export default function DocumentEntries({
  size,
  entries,
  total,
}: {
  size: WidgetSize;
  entries: readonly DocumentEntry[];
  total: number;
}) {
  const t = useTranslations('firecallDashboard');
  const time = useTimeOfDay();
  if (entries.length === 0) return <WidgetEmpty>{t('noEntries')}</WidgetEmpty>;
  return (
    <>
      <WidgetList>
        {entries.slice(0, size === 'S' ? 1 : ROWS_M).map((entry) => (
          <WidgetRow
            key={entry.id}
            lead={
              <Typography variant="caption" color="text.secondary">
                {time(entry.datum)}
              </Typography>
            }
            primary={entry.name}
            secondary={[entry.von, entry.an].filter(Boolean).join(' → ')}
          />
        ))}
      </WidgetList>
      <WidgetMore>{t('entries', { count: total })}</WidgetMore>
    </>
  );
}
