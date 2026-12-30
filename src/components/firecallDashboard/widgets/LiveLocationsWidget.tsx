'use client';

import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { useFormatter, useTranslations } from 'next-intl';
import { isFresh } from '../../../common/liveLocation';
import { useLiveLocations } from '../../../hooks/useLiveLocations';
import useNow from '../../../hooks/useNow';
import NavigateButton from '../../common/NavigateButton';
import useLiveLocationControl from '../../LiveLocation/useLiveLocationControl';
import { useDashboard, type WidgetProps } from '../dashboardContext';
import { Metric, WidgetEmpty, WidgetList, WidgetRow } from '../widgetUi';

/** Who is sharing the location, and the switch for this device. */
export default function LiveLocationsWidget({ size }: WidgetProps) {
  const t = useTranslations('firecallDashboard.liveLocations');
  const format = useFormatter();
  const { firecall } = useDashboard();
  const { isSharing, isPending, toggle, dialogs } = useLiveLocationControl();
  const now = useNow(15_000);
  // The hook only filters when a document changes, not when time passes.
  const others = useLiveLocations()
    .filter((location) => isFresh(location.updatedAtMs, now))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <>
      {others.length === 0 ? (
        <WidgetEmpty>{t('none')}</WidgetEmpty>
      ) : size === 'S' ? (
        <Metric value={others.length} label={t('others', { count: others.length })} />
      ) : (
        <WidgetList>
          {others.map((location) => (
            <WidgetRow
              key={location.id}
              primary={
                location.showDeviceLabel && location.deviceLabel
                  ? `${location.name} (${location.deviceLabel})`
                  : location.name
              }
              secondary={format.relativeTime(Math.min(location.updatedAtMs, now), now)}
              actions={<NavigateButton lat={location.lat} lng={location.lng} />}
            />
          ))}
        </WidgetList>
      )}
      {isSharing && (
        <Typography variant="body2" color="primary" sx={{ mt: 1 }}>
          {t('sharing')}
        </Typography>
      )}
      {/* Not accepted by a read-only firecall. */}
      {(isSharing || !firecall.readOnly) && (
        <Button
          size="small"
          variant={isSharing ? 'outlined' : 'contained'}
          disabled={!isSharing && isPending}
          onClick={toggle}
          sx={{ mt: 1 }}
        >
          {isSharing ? t('stop') : isPending ? t('waiting') : t('share')}
        </Button>
      )}
      {dialogs}
    </>
  );
}
