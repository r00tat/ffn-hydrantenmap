'use client';

import Button from '@mui/material/Button';
import { useTranslations } from 'next-intl';
import { parseTimestamp } from '../../../common/time-format';
import useTicker from '../../../hooks/useTicker';
import type { Firecall } from '../../firebase/firestore';
import { useSnackbar } from '../../providers/SnackbarProvider';
import { useDashboard, type WidgetProps } from '../dashboardContext';
import { Metric, useTimeOfDay, WidgetList, WidgetRow } from '../widgetUi';

type TimeField = 'eintreffen' | 'abruecken';
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** `1:05`; nothing for a firecall whose end was never recorded. */
export function firecallDuration(firecall: Firecall, now: number): string | undefined {
  const start = parseTimestamp(firecall.date)?.valueOf();
  if (start === undefined) return undefined;
  const end = parseTimestamp(firecall.abruecken)?.valueOf();
  const duration = (end ?? now) - start;
  if (duration < 0 || (end === undefined && duration > DAY)) return undefined;
  const minutes = Math.floor(duration / MINUTE);
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
}

/** Alarm, arrival and departure; arrival and departure with one tap. */
export default function TimesWidget({ size }: WidgetProps) {
  const t = useTranslations('firecallDashboard.times');
  const tLabels = useTranslations('einsatzDetails.labels');
  const { firecall, canWrite, patchFirecall } = useDashboard();
  const showSnackbar = useSnackbar();
  const time = useTimeOfDay();
  const now = useTicker(30_000).getTime();
  const duration = firecallDuration(firecall, now);

  const record = async (field: TimeField) => {
    await patchFirecall({ [field]: new Date().toISOString() });
    showSnackbar(t(`${field}Saved`), 'success', {
      label: t('undo'),
      onClick: () => void patchFirecall({ [field]: undefined }),
    });
  };
  const button = (field: TimeField) => (
    <Button size="small" variant="outlined" onClick={() => void record(field)}>
      {t(`${field}Now`)}
    </Button>
  );
  const next: TimeField | undefined = !firecall.eintreffen
    ? 'eintreffen'
    : !firecall.abruecken
      ? 'abruecken'
      : undefined;

  if (size === 'S') {
    return (
      <>
        <Metric
          value={duration ? t('hours', { duration }) : time(firecall.date)}
          label={t('since', { time: time(firecall.date) })}
        />
        {canWrite && next && button(next)}
      </>
    );
  }
  return (
    <>
      <Metric value={duration ? t('hours', { duration }) : '–'} label={t('duration')} />
      <WidgetList>
        <WidgetRow primary={tLabels('alarmierung')} actions={time(firecall.date)} />
        {(['eintreffen', 'abruecken'] as const).map((field) => (
          <WidgetRow
            key={field}
            primary={tLabels(field)}
            actions={!firecall[field] && canWrite ? button(field) : time(firecall[field])}
          />
        ))}
      </WidgetList>
    </>
  );
}
