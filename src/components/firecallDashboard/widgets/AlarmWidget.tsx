'use client';

import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import type { BlaulichtSmsAlarm } from '../../../app/blaulicht-sms/actions';
import AlarmCard from '../../../app/blaulicht-sms/AlarmCard';
import { firecallAlarmIds } from '../../firebase/firestore';
import { useDashboard, type WidgetProps } from '../dashboardContext';
import { Metric, WidgetEmpty } from '../widgetUi';

/** Persons over all alarms: the same person has another ID in each of them. */
export function countResponses(alarms: BlaulichtSmsAlarm[]) {
  const yes = new Set<string>();
  const no = new Set<string>();
  const functions = new Map<string, number>();
  for (const recipient of alarms.flatMap((a) => a.recipients)) {
    if (recipient.participation === 'no') no.add(recipient.name);
    if (recipient.participation !== 'yes' || yes.has(recipient.name)) continue;
    yes.add(recipient.name);
    for (const { shortForm } of recipient.functions) {
      functions.set(shortForm, (functions.get(shortForm) ?? 0) + 1);
    }
  }
  return {
    yes: yes.size,
    no: [...no].filter((name) => !yes.has(name)).length,
    functions: [...functions].sort((a, b) => b[1] - a[1]),
  };
}

export default function AlarmWidget({ size }: WidgetProps) {
  const t = useTranslations('firecallDashboard.alarm');
  const tDetails = useTranslations('einsatzDetails');
  const { firecall, alarms } = useDashboard();
  const responses = useMemo(() => countResponses(alarms ?? []), [alarms]);

  if (!alarms) return <CircularProgress size={24} />;
  if (alarms.length === 0) {
    return (
      <WidgetEmpty>
        {size === 'S'
          ? t('unavailable')
          : tDetails('blaulichtSmsLoadError', { id: firecallAlarmIds(firecall).join(', ') })}
      </WidgetEmpty>
    );
  }
  if (size === 'L') {
    return (
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {alarms.map((a) => (
          <AlarmCard key={a.alarmId} alarm={a} defaultExpandRecipients={false} />
        ))}
      </Box>
    );
  }
  const counts = <Metric value={responses.yes} label={t('confirmed', { declined: responses.no })} />;
  if (size === 'S') return counts;
  return (
    <>
      {counts}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, my: 1 }}>
        {responses.functions.map(([shortForm, count]) => (
          <Chip key={shortForm} size="small" label={`${shortForm} ${count}`} />
        ))}
      </Box>
      <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
        {alarms[0].alarmText}
      </Typography>
    </>
  );
}
