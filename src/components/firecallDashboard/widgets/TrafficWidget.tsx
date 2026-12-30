'use client';

import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import useNearbyRoadEvents from '../../../hooks/useNearbyRoadEvents';
import useOnline from '../../../hooks/useOnline';
import RoadEventDetails, { ROAD_EVENT_COLORS } from '../../Map/layers/RoadEventDetails';
import { useDashboard, useWidgetSlot, type WidgetProps } from '../dashboardContext';
import { Metric, useDistance, WidgetEmpty } from '../widgetUi';

const RADIUS_KM = 10;
const LIMIT_M = 3;

/** Closures and roadworks around the incident, always with their full text. */
export default function TrafficWidget({ size }: WidgetProps) {
  const t = useTranslations('firecallDashboard.traffic');
  const tMore = useTranslations('firecallDashboard');
  const tEvents = useTranslations('roadEvents');
  const distance = useDistance();
  const online = useOnline();
  const { expand } = useWidgetSlot();
  const { lat, lng } = useDashboard().firecall;
  const { events, status } = useNearbyRoadEvents(lat, lng, RADIUS_KM * 1000, online);

  const notice = !online
    ? tEvents('offline')
    : status === 'loading'
      ? tMore('nearby.loading')
      : status === 'ready'
        ? undefined
        : tEvents(status);
  if (events.length === 0) {
    // "No reports" only when all of them could be loaded.
    return <WidgetEmpty>{notice ?? t('none', { radius: RADIUS_KM })}</WidgetEmpty>;
  }

  const closures = events.filter((e) => e.kind === 'closure').length;
  const noticeLine = notice && (
    <Typography variant="caption" color="error" component="p">
      {notice}
    </Typography>
  );
  if (size === 'S') {
    return (
      <>
        <Metric
          value={events.length}
          label={
            <>
              {t('summary', { count: events.length, radius: RADIUS_KM })}
              {closures > 0 && (
                <Box sx={{ color: ROAD_EVENT_COLORS.closure, fontWeight: 700 }}>
                  {t('closures', { count: closures })}
                </Box>
              )}
            </>
          }
        />
        {noticeLine}
      </>
    );
  }
  const shown = size === 'M' ? events.slice(0, LIMIT_M) : events;
  return (
    <>
      {noticeLine}
      <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0 }}>
        {shown.map((event) => (
          <Box
            component="li"
            key={event.key}
            sx={{
              py: 1,
              borderTop: 1,
              borderColor: 'divider',
              '&:first-of-type': { borderTop: 0, pt: 0 },
            }}
          >
            <RoadEventDetails event={event} />
            <Typography variant="caption" color="text.secondary">
              {t('distance', { distance: distance(event.distance) })}
            </Typography>
          </Box>
        ))}
      </Box>
      {shown.length < events.length && (
        <Link component="button" variant="body2" onClick={expand}>
          {tMore('more', { count: events.length - shown.length })}
        </Link>
      )}
    </>
  );
}
