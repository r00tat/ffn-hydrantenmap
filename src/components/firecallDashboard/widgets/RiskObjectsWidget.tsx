'use client';

import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { RisikoobjektMatchList, useRisikoobjektMatches } from '../../Objektplan/RisikoobjektMatches';
import { useDashboard, type WidgetProps } from '../dashboardContext';
import { WidgetEmpty } from '../widgetUi';

/**
 * Objects with plans that may belong to the firecall. Not on the dashboard,
 * the matches stay above the widgets (see `FirecallDashboard`).
 */
export default function RiskObjectsWidget({ size }: WidgetProps) {
  const t = useTranslations('firecallDashboard.riskObjects');
  const tMatch = useTranslations('risikoobjektMatch');
  const { firecall } = useDashboard();
  const matches = useRisikoobjektMatches(firecall);
  if (matches.length === 0) return <WidgetEmpty>{t('none')}</WidgetEmpty>;
  const shown = size === 'S' ? matches.slice(0, 1) : matches;
  return (
    <>
      <Typography variant="body2" color="text.secondary">
        {tMatch('hint')}
      </Typography>
      <RisikoobjektMatchList matches={shown} />
      {matches.length > shown.length && (
        <WidgetEmpty>{t('more', { count: matches.length - shown.length })}</WidgetEmpty>
      )}
    </>
  );
}
