'use client';

import EditNoteIcon from '@mui/icons-material/EditNote';
import { useTranslations } from 'next-intl';
import useFahrtenbuchEntries from '../../../hooks/useFahrtenbuchEntries';
import useFirebaseLogin from '../../../hooks/useFirebaseLogin';
import EinsatzFahrtenbuch from '../../Fahrtenbuch/EinsatzFahrtenbuch';
import { useDashboard, useWidgetSlot, type WidgetProps } from '../dashboardContext';
import {
  ActionIcon,
  Metric,
  useTimeOfDay,
  WidgetActions,
  WidgetList,
  WidgetRow,
} from '../widgetUi';

function TripList() {
  const { firecall } = useDashboard();
  const { groups } = useFirebaseLogin();
  const time = useTimeOfDay();
  // Only members may read the trips of a group.
  const groupId = firecall.group && groups?.includes(firecall.group) ? firecall.group : undefined;
  const entries = useFahrtenbuchEntries(groupId, { firecallId: firecall.id });
  return (
    <WidgetList>
      {entries.map((entry) => (
        <WidgetRow
          key={entry.id}
          primary={entry.vehicleName}
          secondary={entry.driverName}
          actions={`${time(entry.abfahrt)}–${time(entry.ankunft)}`}
        />
      ))}
    </WidgetList>
  );
}

/** Recorded trips of the firecall; expanded, all vehicles are entered at once. */
export default function TripLogWidget({ size }: WidgetProps) {
  const t = useTranslations('firecallDashboard.tripLog');
  const { firecall, canWrite } = useDashboard();
  const { expand } = useWidgetSlot();
  if (size === 'L') return <EinsatzFahrtenbuch firecallId={firecall.id} firecall={firecall} />;
  return (
    <>
      {canWrite && (
        <WidgetActions>
          <ActionIcon label={t('record')} onClick={expand}>
            <EditNoteIcon />
          </ActionIcon>
        </WidgetActions>
      )}
      <Metric value={firecall.fahrtenbuchEntryCount ?? 0} label={t('trips')} />
      {size === 'M' && <TripList />}
    </>
  );
}
