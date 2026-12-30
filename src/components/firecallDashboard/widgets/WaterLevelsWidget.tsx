'use client';

import WaterDropIcon from '@mui/icons-material/WaterDrop';
import Link from '@mui/material/Link';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { nearest } from '../../../common/nearby';
import useWaterLevels, {
  waterLevelDetailUrl,
  type WaterLevelStation,
} from '../../../hooks/useWaterLevels';
import { useDashboard, type WidgetProps } from '../dashboardContext';
import { Metric, useDistance, WidgetEmpty, WidgetList, WidgetRow } from '../widgetUi';

const RADIUS_KM = 50;
const LIMIT = 6;

/** Gauges around the incident, each with the time of its measurement. */
export default function WaterLevelsWidget({ size }: WidgetProps) {
  const t = useTranslations('firecallDashboard.waterLevels');
  const tNearby = useTranslations('firecallDashboard.nearby');
  const distance = useDistance();
  const { lat, lng } = useDashboard().firecall;
  const { stations, status } = useWaterLevels();
  const gauges = useMemo(() => {
    if (lat === undefined || lng === undefined) return [];
    // Some stations only measure rain or groundwater.
    const measuring = stations.filter((s) => s.waterLevel || s.discharge);
    return nearest(measuring, { lat, lng }, { radiusM: RADIUS_KM * 1000, limit: LIMIT });
  }, [stations, lat, lng]);

  const value = (s: WaterLevelStation) =>
    s.waterLevel
      ? `${s.waterLevel} ${s.waterLevelUnit}`
      : t('discharge', { value: s.discharge ?? '–' });
  const asOf = (s: WaterLevelStation) => t('asOf', { time: s.timestamp || '–' });

  if (gauges.length === 0) {
    return (
      <WidgetEmpty>
        {status === 'loading'
          ? tNearby('loading')
          : status === 'failed'
            ? t('failed')
            : t('none', { radius: RADIUS_KM })}
      </WidgetEmpty>
    );
  }
  if (size === 'S') {
    const [gauge] = gauges;
    return (
      <Metric
        value={value(gauge)}
        label={
          <>
            {gauge.name} · {distance(gauge.distance)}
            <br />
            {asOf(gauge)}
          </>
        }
      />
    );
  }
  return (
    <>
      {status === 'failed' && (
        <Typography variant="body2" color="error">
          {t('failed')}
        </Typography>
      )}
      <WidgetList>
        {gauges.map((gauge) => (
          <WidgetRow
            key={`${gauge.source}-${gauge.type}-${gauge.slug}`}
            lead={<WaterDropIcon fontSize="small" sx={{ color: gauge.color }} />}
            primary={
              <Link
                href={waterLevelDetailUrl(gauge)}
                target="_blank"
                rel="noopener noreferrer"
                color="inherit"
              >
                {[gauge.name, gauge.rivername].filter(Boolean).join(' · ')}
              </Link>
            }
            secondary={[distance(gauge.distance), gauge.drainLevel, asOf(gauge)]
              .filter(Boolean)
              .join(' · ')}
            actions={<strong>{value(gauge)}</strong>}
          />
        ))}
      </WidgetList>
      <Typography variant="caption" color="text.secondary">
        {t('source')}
      </Typography>
    </>
  );
}
