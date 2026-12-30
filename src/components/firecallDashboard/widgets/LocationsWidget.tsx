'use client';

import AddIcon from '@mui/icons-material/Add';
import { useTranslations } from 'next-intl';
import useFirecallLocations from '../../../hooks/useFirecallLocations';
import StatusChip from '../../Einsatzorte/StatusChip';
import { getLocationDisplayName } from '../../Einsatzorte/locationDiary';
import { locationStatusPatch } from '../../Einsatzorte/locationStatus';
import useLocationDiary from '../../Einsatzorte/useLocationDiary';
import type { FirecallLocation, LocationStatus } from '../../firebase/firestore';
import EinsatzorteWrapper from '../../pages/EinsatzorteWrapper';
import { useSnackbar } from '../../providers/SnackbarProvider';
import { useDashboard, useWidgetSlot, type WidgetProps } from '../dashboardContext';
import {
  ActionIcon,
  Metric,
  WidgetActions,
  WidgetEmpty,
  WidgetList,
  WidgetRow,
} from '../widgetUi';

const ROWS_M = 5;
const CLOSED: readonly LocationStatus[] = ['erledigt', 'kein einsatz'];

function LocationsSummary({ size }: WidgetProps) {
  const t = useTranslations('firecallDashboard.locations');
  const tCommon = useTranslations('common');
  const { canWrite } = useDashboard();
  const { expand } = useWidgetSlot();
  const { locations, updateLocation } = useFirecallLocations();
  const addDiaryEntry = useLocationDiary();
  const showSnackbar = useSnackbar();

  const isClosed = (l: FirecallLocation) => CLOSED.includes(l.status);
  const open = locations.filter((l) => !isClosed(l));
  const rows = [...open, ...locations.filter(isClosed)];

  const changeStatus = async (location: FirecallLocation, status: LocationStatus) => {
    if (!location.id || status === location.status) return;
    try {
      await updateLocation(location.id, locationStatusPatch(location, status));
      // Same diary line as on the page of the locations.
      void addDiaryEntry(`Einsatzort ${getLocationDisplayName(location)}: ${status}`);
    } catch (err) {
      console.error('changing the location status failed', err);
      showSnackbar(tCommon('saveError'), 'error');
    }
  };

  return (
    <>
      {canWrite && (
        <WidgetActions>
          <ActionIcon label={t('add')} onClick={expand}>
            <AddIcon />
          </ActionIcon>
        </WidgetActions>
      )}
      <Metric value={open.length} label={t('open', { total: locations.length })} />
      {size !== 'S' && rows.length > 0 && (
        <WidgetList>
          {rows.slice(0, ROWS_M).map((location) => (
            <WidgetRow
              key={location.id}
              primary={getLocationDisplayName(location)}
              secondary={Object.values(location.vehicles).join(', ')}
              actions={
                <StatusChip
                  status={location.status || 'offen'}
                  readOnly={!canWrite}
                  onChange={(status) => void changeStatus(location, status)}
                />
              }
            />
          ))}
        </WidgetList>
      )}
      {size !== 'S' && rows.length > ROWS_M && (
        <WidgetEmpty>{t('more', { count: rows.length - ROWS_M })}</WidgetEmpty>
      )}
    </>
  );
}

/**
 * Incident locations. Only expanded with the page's own list: that one fetches
 * locations from e-mails every minute.
 */
export default function LocationsWidget({ size }: WidgetProps) {
  return size === 'L' ? <EinsatzorteWrapper hideTitle /> : <LocationsSummary size={size} />;
}
