'use client';

import LocalShippingIcon from '@mui/icons-material/LocalShipping';
import Button from '@mui/material/Button';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { visibleCrewAssignments } from '../../../common/crewMerge';
import { nimmtBesatzung } from '../../../common/vehicle-utils';
import { isOwnVehicle } from '../../../common/vehicleGroups';
import useCrewAlarmSync from '../../../hooks/useCrewAlarmSync';
import useCrewAssignments from '../../../hooks/useCrewAssignments';
import useEinteilungRules from '../../../hooks/useEinteilungRules';
import useOwnFleet from '../../../hooks/useOwnFleet';
import useVehicles from '../../../hooks/useVehicles';
import type { CrewAssignment, Fzg } from '../../firebase/firestore';
import CrewDispatch from '../../pages/CrewDispatch';
import { useDashboard, type WidgetProps } from '../dashboardContext';
import { Metric, WidgetEmpty, WidgetList, WidgetMore, WidgetRow } from '../widgetUi';

const ROWS_M = 5;

function VehicleButton({
  person,
  vehicles,
  onAssign,
}: {
  person: CrewAssignment;
  vehicles: Fzg[];
  onAssign: (vehicle: Fzg) => void;
}) {
  const t = useTranslations('firecallDashboard.dispatch');
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <Button
        size="small"
        startIcon={<LocalShippingIcon />}
        aria-haspopup="menu"
        aria-label={t('assignPerson', { name: person.name })}
        onClick={(event) => setAnchor(event.currentTarget)}
      >
        {t('assign')}
      </Button>
      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}>
        {vehicles.map((vehicle) => (
          <MenuItem
            key={vehicle.id}
            onClick={() => {
              setAnchor(null);
              onAssign(vehicle);
            }}
          >
            {vehicle.name}
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}

function OpenAssignments({ size }: WidgetProps) {
  const t = useTranslations('firecallDashboard.dispatch');
  const tDashboard = useTranslations('firecallDashboard');
  const { firecall, alarms, canWrite } = useDashboard();
  const { crewAssignments, syncFromAlarms, assignVehicle } = useCrewAssignments();
  const { rules, loaded } = useEinteilungRules(firecall.group);
  const { vehicles } = useVehicles();
  const fleet = useOwnFleet();
  // As in the crew widget: waits for the rules, they name the tablets.
  useCrewAlarmSync(loaded ? alarms : undefined, syncFromAlarms, canWrite, rules?.hiddenRecipients);

  const crew = visibleCrewAssignments(crewAssignments, alarms);
  const open = crew
    .filter((person) => !person.vehicleId)
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const crewVehicles = vehicles.filter(
    (vehicle) => vehicle.id && isOwnVehicle(vehicle, fleet) && nimmtBesatzung(vehicle),
  );

  const total = <Metric value={open.length} label={t('open', { total: crew.length })} />;
  if (size === 'S') return total;
  return (
    <>
      {total}
      {canWrite && open.length > 0 && crewVehicles.length === 0 && (
        <WidgetEmpty>{t('noVehicles')}</WidgetEmpty>
      )}
      <WidgetList>
        {open.slice(0, ROWS_M).map((person) => (
          <WidgetRow
            key={person.id ?? person.recipientId}
            primary={person.name}
            secondary={person.qualifications?.map((q) => q.shortForm).join(', ')}
            actions={
              canWrite &&
              crewVehicles.length > 0 && (
                <VehicleButton
                  person={person}
                  vehicles={crewVehicles}
                  onAssign={(vehicle) =>
                    person.id && void assignVehicle(person.id, vehicle.id!, vehicle.name)
                  }
                />
              )
            }
          />
        ))}
      </WidgetList>
      {open.length > ROWS_M && (
        <WidgetMore>{tDashboard('more', { count: open.length - ROWS_M })}</WidgetMore>
      )}
    </>
  );
}

/** Who still needs a vehicle; the whole vehicle assignment when expanded. */
export default function DispatchWidget({ size }: WidgetProps) {
  const { alarms } = useDashboard();
  return size === 'L' ? (
    <CrewDispatch embedded alarms={alarms} />
  ) : (
    <OpenAssignments size={size} />
  );
}
