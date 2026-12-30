'use client';

import AddIcon from '@mui/icons-material/Add';
import { useTranslations } from 'next-intl';
import GeraeteEinsatzSection from '../../Geraete/einsatz/GeraeteEinsatzSection';
import useGeraetEinsatz from '../../Geraete/einsatz/useGeraetEinsatz';
import { useDashboard, useWidgetSlot, type WidgetProps } from '../dashboardContext';
import {
  ActionIcon,
  Metric,
  useTimeOfDay,
  WidgetActions,
  WidgetMore,
  WidgetList,
  WidgetRow,
} from '../widgetUi';

const ROWS_M = 6;

function EquipmentSummary({ size }: WidgetProps) {
  const t = useTranslations('firecallDashboard.equipment');
  const { firecall, canWrite } = useDashboard();
  const { expand } = useWidgetSlot();
  const { entries } = useGeraetEinsatz(firecall.id);
  const time = useTimeOfDay();
  const consumed = entries.filter((e) => e.art === 'verbraucht').length;
  return (
    <>
      {canWrite && (
        <WidgetActions>
          <ActionIcon label={t('add')} onClick={expand}>
            <AddIcon />
          </ActionIcon>
        </WidgetActions>
      )}
      <Metric value={entries.length - consumed} label={t('used', { consumed })} />
      {size !== 'S' && (
        <WidgetList>
          {entries.slice(0, ROWS_M).map((entry) => (
            <WidgetRow
              key={entry.id}
              primary={entry.geraetName}
              secondary={time(entry.zeitpunkt)}
              actions={entry.menge ? `${entry.menge} ×` : undefined}
            />
          ))}
        </WidgetList>
      )}
      {size !== 'S' && entries.length > ROWS_M && (
        <WidgetMore>{t('more', { count: entries.length - ROWS_M })}</WidgetMore>
      )}
    </>
  );
}

/** Equipment used and material consumed at the firecall. */
export default function EquipmentWidget({ size }: WidgetProps) {
  return size === 'L' ? <GeraeteEinsatzSection embedded /> : <EquipmentSummary size={size} />;
}
