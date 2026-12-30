'use client';

import AddIcon from '@mui/icons-material/Add';
import Button from '@mui/material/Button';
import { useTranslations } from 'next-intl';
import { useContext, useMemo } from 'react';
import { FirecallContext } from '../../../hooks/useFirecall';
import useFirecallItemUpdate from '../../../hooks/useFirecallItemUpdate';
import useVehicles from '../../../hooks/useVehicles';
import type { FirecallItem } from '../../firebase/firestore';
import EinsatzmittelQuickAdd from '../../pages/EinsatzmittelQuickAdd';
import { calculateStrength } from '../../pages/fahrzeuge-utils';
import { deploymentStatus } from '../../pages/einsatzmittel-overview';
import StrengthTable from '../../pages/StrengthTable';
import { useDashboard, useWidgetSlot, type WidgetProps } from '../dashboardContext';
import {
  ActionIcon,
  Metric,
  useTimeOfDay,
  WidgetActions,
  WidgetEmpty,
  WidgetMore,
  WidgetList,
  WidgetRow,
} from '../widgetUi';

const ROWS_M = 6;
/** Those still on their way first: they need the next tap. */
const ORDER = { alerted: 0, arrived: 1, departed: 2 };

/** Forces at the firecall; arrival and departure of a vehicle with one tap. */
export default function StrengthWidget({ size }: WidgetProps) {
  const t = useTranslations('firecallDashboard.strength');
  const { canWrite } = useDashboard();
  const { expand } = useWidgetSlot();
  const { crewAssignments } = useContext(FirecallContext);
  const { displayItems } = useVehicles();
  const updateItem = useFirecallItemUpdate('record');
  const time = useTimeOfDay();
  const strength = useMemo(
    () => calculateStrength(displayItems, crewAssignments),
    [displayItems, crewAssignments],
  );

  if (size === 'L') {
    return (
      <>
        {canWrite && <EinsatzmittelQuickAdd items={displayItems} />}
        {strength.rows.length > 0 ? (
          <StrengthTable items={displayItems} />
        ) : (
          <WidgetEmpty>{t('empty')}</WidgetEmpty>
        )}
      </>
    );
  }

  const add = canWrite && (
    <WidgetActions>
      <ActionIcon label={t('add')} onClick={expand}>
        <AddIcon />
      </ActionIcon>
    </WidgetActions>
  );
  const total = (
    <Metric
      value={strength.totalMann}
      label={t('summary', { units: strength.totalUnits, scba: strength.totalAts })}
    />
  );
  if (size === 'S') {
    return (
      <>
        {add}
        {total}
      </>
    );
  }

  const byId = new Map(displayItems.map((item) => [item.id, item]));
  const rows = strength.rows
    .map((row) => ({ row, status: deploymentStatus(row) }))
    .sort((a, b) => ORDER[a.status ?? 'alerted'] - ORDER[b.status ?? 'alerted']);
  const record = (item: FirecallItem, field: 'eintreffen' | 'abruecken') => {
    // The hook reports a failure itself.
    updateItem({ ...item, [field]: new Date().toISOString() } as FirecallItem).catch(() => {});
  };
  return (
    <>
      {add}
      {total}
      <WidgetList>
        {rows.slice(0, ROWS_M).map(({ row, status }) => {
          const item = byId.get(row.id);
          const next = status === 'arrived' ? 'abruecken' : 'eintreffen';
          const since = row.abruecken ?? row.eintreffen ?? row.alarmierung;
          return (
            <WidgetRow
              key={row.id ?? row.name}
              primary={row.name}
              secondary={[
                t('men', { count: row.mann }),
                status && t(`status.${status}`, { time: time(since) }),
              ]
                .filter(Boolean)
                .join(' · ')}
              actions={
                canWrite &&
                item &&
                status !== 'departed' && (
                  <Button size="small" onClick={() => record(item, next)}>
                    {t(`${next}Now`)}
                  </Button>
                )
              }
            />
          );
        })}
      </WidgetList>
      {rows.length > ROWS_M && <WidgetMore>{t('more', { count: rows.length - ROWS_M })}</WidgetMore>}
    </>
  );
}
