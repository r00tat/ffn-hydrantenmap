'use client';

import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import useFirebaseLogin from '../../../hooks/useFirebaseLogin';
import { useDashboard, type WidgetProps } from '../dashboardContext';
import { WidgetEmpty, WidgetList, WidgetRow } from '../widgetUi';

/** Description, group and fire department. */
export default function OverviewWidget({ size }: WidgetProps) {
  const t = useTranslations('einsatzDetails.labels');
  const tDashboard = useTranslations('firecallDashboard');
  const { firecall } = useDashboard();
  const { myGroups } = useFirebaseLogin();

  const description = firecall.description ? (
    <Typography
      variant="body2"
      component="div"
      sx={{
        whiteSpace: 'pre-line',
        overflowWrap: 'anywhere',
        ...(size === 'S' && {
          display: '-webkit-box',
          WebkitLineClamp: 3,
          WebkitBoxOrient: 'vertical',
          overflow: 'hidden',
          whiteSpace: 'normal',
        }),
      }}
    >
      {firecall.description}
    </Typography>
  ) : (
    <WidgetEmpty>{tDashboard('noDescription')}</WidgetEmpty>
  );
  if (size === 'S') return description;

  const group = myGroups?.find((g) => g.id === firecall.group)?.name || firecall.group;
  return (
    <>
      <Box sx={{ mb: 1 }}>{description}</Box>
      <WidgetList>
        {group && <WidgetRow primary={t('group')} actions={group} />}
        {firecall.fw && <WidgetRow primary={t('fw')} actions={firecall.fw} />}
      </WidgetList>
    </>
  );
}
