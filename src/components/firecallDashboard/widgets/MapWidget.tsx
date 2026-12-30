'use client';

import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useDashboard, type WidgetProps } from '../dashboardContext';
import { WidgetEmpty } from '../widgetUi';

const DashboardMap = dynamic(() => import('../DashboardMap'), {
  ssr: false,
  loading: () => <CircularProgress size={24} />,
});

/** The situation on a small map; the title leads to the real one. */
export default function MapWidget({ size }: WidgetProps) {
  const t = useTranslations('firecallDashboard');
  const { lat, lng } = useDashboard().firecall;
  if (typeof lat !== 'number' || typeof lng !== 'number') {
    return <WidgetEmpty>{t('noPosition')}</WidgetEmpty>;
  }
  return (
    // `isolation`: Leaflet's panes would lie above menus of the page.
    <Box sx={{ height: size === 'L' ? { xs: 320, md: 440 } : 260, isolation: 'isolate' }}>
      <DashboardMap center={[lat, lng]} />
    </Box>
  );
}
