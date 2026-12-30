'use client';

import Typography from '@mui/material/Typography';
import { useLocale, useTranslations } from 'next-intl';
import { degreesToCompass } from '../../../common/compass';
import { directionTo } from '../../../common/nearby';
import type { WaterSupplyCandidate } from '../../../common/waterSupply';
import useNearbyWaterSupply from '../../../hooks/useNearbyWaterSupply';
import NavigateButton from '../../common/NavigateButton';
import { useDashboard, type WidgetProps } from '../dashboardContext';
import { Metric, useDistance, WidgetEmpty, WidgetList, WidgetRow } from '../widgetUi';

const RADIUS_KM = 1;
const LIMIT = 6;

/** The nearest hydrants, suction points and ponds with distance and direction. */
export default function WaterSupplyWidget({ size }: WidgetProps) {
  const t = useTranslations('firecallDashboard.waterSupply');
  const tNearby = useTranslations('firecallDashboard.nearby');
  const locale = useLocale();
  const distance = useDistance();
  const { lat, lng } = useDashboard().firecall;
  const { candidates, status } = useNearbyWaterSupply(lat, lng, RADIUS_KM * 1000, LIMIT);

  if (candidates.length === 0 || lat === undefined || lng === undefined) {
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

  const title = (c: WaterSupplyCandidate) =>
    `${c.typ || t(`kinds.${c.kind}`)} ${c.name ?? ''}`.trim();
  const where = (c: WaterSupplyCandidate) =>
    `${distance(c.distance)} ${degreesToCompass(directionTo({ lat, lng }, c), locale)}`;
  const details = (c: WaterSupplyCandidate) =>
    [
      c.dimension && t('dimension', { value: c.dimension }),
      c.statischerDruck !== undefined && t('pressure', { value: c.statischerDruck }),
      c.wasserentnahme !== undefined && t('flow', { value: c.wasserentnahme }),
      c.fassungsvermoegen !== undefined && t('volume', { value: c.fassungsvermoegen }),
      c.adresse,
    ]
      .filter(Boolean)
      .join(' · ');

  if (size === 'S') {
    const [first] = candidates;
    return <Metric value={where(first)} label={title(first)} />;
  }
  return (
    <>
      <WidgetList>
        {candidates.map((c) => (
          <WidgetRow
            key={`${c.kind}-${c.name}`}
            primary={title(c)}
            secondary={details(c)}
            actions={
              <>
                <strong>{where(c)}</strong>
                <NavigateButton lat={c.lat} lng={c.lng} />
              </>
            }
          />
        ))}
      </WidgetList>
      <Typography variant="caption" color="text.secondary">
        {t('beeline')}
      </Typography>
    </>
  );
}
