'use client';

import { useTranslations } from 'next-intl';
import DataTable, { DataTableColumn, TableSort } from '../common/DataTable';
import {
  AssignableUnit,
  FirecallLocation,
  defaultFirecallLocation,
} from '../firebase/firestore';
import EinsatzorteCard from './EinsatzorteCard';
import EinsatzorteRow from './EinsatzorteRow';

export type EinsatzorteSortField =
  | 'name'
  | 'address'
  | 'status'
  | 'vehicles'
  | 'alarmTime'
  | 'startTime'
  | 'doneTime'
  | 'created';

interface EinsatzorteTableProps {
  locations: FirecallLocation[];
  onUpdate: (id: string, updates: Partial<FirecallLocation>) => void;
  onDelete: (id: string) => void;
  onAdd: (location: Partial<FirecallLocation>) => void;
  mapVehicles: AssignableUnit[];
  kostenersatzVehicleNames: Set<string>;
  onKostenersatzVehicleSelected?: (vehicleName: string, location: FirecallLocation) => void;
  onMapVehicleSelected?: (vehicleId: string, vehicleName: string, location: FirecallLocation) => void;
  onCreateVehicle?: (name: string, fw: string, location: FirecallLocation) => void;
  sort: TableSort<EinsatzorteSortField>;
  /** View for firecall guests without write access. */
  readOnly?: boolean;
}

/**
 * The input for a new location. One object for good: row and card take over
 * a changed `location`, a fresh one per render would wipe what was typed.
 */
const NEW_LOCATION = {
  ...defaultFirecallLocation,
  created: '',
  creator: '',
} as FirecallLocation;

/** Locations as rows with inputs, as cards on a narrow screen. */
export default function EinsatzorteTable({
  locations,
  onUpdate,
  onDelete,
  onAdd,
  sort,
  readOnly = false,
  ...vehicleProps
}: EinsatzorteTableProps) {
  const t = useTranslations('einsatzorte.cols');

  // Row and card render the cells, the columns only give the headings.
  const column = (
    id: string,
    minWidth?: number,
    sortField?: EinsatzorteSortField,
  ): DataTableColumn<FirecallLocation, EinsatzorteSortField> => ({
    id,
    label: id === 'actions' ? '' : t(id as 'name'),
    minWidth,
    sortField,
    render: () => null,
  });
  const columns = [
    column('name', 150, 'name'),
    column('address', 240, 'address'),
    column('status', undefined, 'status'),
    column('vehicles', 200, 'vehicles'),
    column('description', 200),
    column('alarmTime', 80, 'alarmTime'),
    column('startTime', 80, 'startTime'),
    column('doneTime', 80, 'doneTime'),
    column('coordinates', 160),
    column('actions'),
  ];

  const entryProps = (location: FirecallLocation) =>
    location === NEW_LOCATION
      ? { location, isNew: true, onChange: () => {}, onAdd, ...vehicleProps }
      : {
          location,
          onChange: (updates: Partial<FirecallLocation>) =>
            onUpdate(location.id!, updates),
          onDelete: () => onDelete(location.id!),
          readOnly,
          ...vehicleProps,
        };

  return (
    <DataTable
      columns={columns}
      // The last entry is the input for new locations.
      rows={readOnly ? locations : [...locations, NEW_LOCATION]}
      rowKey={(location) => location.id ?? 'new'}
      sort={sort}
      maxHeight="calc(100vh - 200px)"
      renderRow={(location) => <EinsatzorteRow {...entryProps(location)} />}
      renderCard={(location) => <EinsatzorteCard {...entryProps(location)} />}
    />
  );
}
