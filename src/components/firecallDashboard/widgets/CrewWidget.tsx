'use client';

import AssignmentIndIcon from '@mui/icons-material/AssignmentInd';
import IconButton from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import { useTranslations } from 'next-intl';
import { visibleCrewAssignments } from '../../../common/crewMerge';
import useCrewAlarmSync from '../../../hooks/useCrewAlarmSync';
import useCrewAssignments from '../../../hooks/useCrewAssignments';
import useEinteilungRules from '../../../hooks/useEinteilungRules';
import { useRouteEnabled } from '../../../hooks/useFeature';
import CrewAssignmentBoard from '../../pages/CrewAssignmentBoard';
import FirecallLink from '../../site/FirecallLink';
import { useDashboard, type WidgetProps } from '../dashboardContext';
import { Metric, WidgetActions, WidgetEmpty, WidgetList, WidgetRow } from '../widgetUi';

const ROWS_M = 6;

function CrewSummary({ size }: WidgetProps) {
  const t = useTranslations('firecallDashboard.crew');
  const { firecall, alarms, canWrite } = useDashboard();
  const { crewAssignments, syncFromAlarms } = useCrewAssignments();
  const { rules, loaded } = useEinteilungRules(firecall.group);
  // The board does the same when it is open; without this the numbers would
  // stay empty until someone opens it. Waits for the rules: they name the
  // recipients that are tablets and not persons.
  useCrewAlarmSync(loaded ? alarms : undefined, syncFromAlarms, canWrite, rules?.hiddenRecipients);

  const crew = visibleCrewAssignments(crewAssignments, alarms);
  const byVehicle = new Map<string, string[]>();
  for (const person of crew) {
    if (!person.vehicleId) continue;
    const name = person.vehicleName || person.vehicleId;
    byVehicle.set(name, [...(byVehicle.get(name) ?? []), person.name]);
  }
  const unassigned = crew.filter((person) => !person.vehicleId).length;
  const total = <Metric value={crew.length} label={t('unassigned', { count: unassigned })} />;
  if (size === 'S') return total;
  return (
    <>
      {total}
      {byVehicle.size === 0 ? (
        <WidgetEmpty>{t('empty')}</WidgetEmpty>
      ) : (
        <WidgetList>
          {[...byVehicle].slice(0, ROWS_M).map(([vehicle, names]) => (
            <WidgetRow
              key={vehicle}
              primary={vehicle}
              secondary={names.join(', ')}
              actions={names.length}
            />
          ))}
        </WidgetList>
      )}
    </>
  );
}

/** Crew per vehicle; the board to change it when expanded. */
export default function CrewWidget({ size }: WidgetProps) {
  const t = useTranslations('firecallDashboard.crew');
  const { firecall, alarms } = useDashboard();
  const isRouteEnabled = useRouteEnabled();
  const assignmentPage = `/einsatz/${firecall.id}/einteilung`;
  return (
    <>
      {isRouteEnabled(assignmentPage) && (
        <WidgetActions>
          <Tooltip title={t('assign')}>
            <IconButton
              size="small"
              color="primary"
              component={FirecallLink}
              href={assignmentPage}
              aria-label={t('assign')}
            >
              <AssignmentIndIcon />
            </IconButton>
          </Tooltip>
        </WidgetActions>
      )}
      {size === 'L' ? <CrewAssignmentBoard alarms={alarms} hideTitle /> : <CrewSummary size={size} />}
    </>
  );
}
