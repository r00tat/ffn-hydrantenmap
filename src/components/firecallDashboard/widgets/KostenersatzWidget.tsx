'use client';

import AddIcon from '@mui/icons-material/Add';
import IconButton from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import { useFormatter, useTranslations } from 'next-intl';
import Link from 'next/link';
import { getDisplayStatus } from '../../../common/kostenersatz';
import { useFirecallKostenersatz } from '../../../hooks/useKostenersatz';
import { KostenersatzList } from '../../Kostenersatz';
import { useDashboard, type WidgetProps } from '../dashboardContext';
import { Metric, WidgetActions, WidgetList, WidgetRow } from '../widgetUi';

const ROWS_M = 5;

function KostenersatzSummary({ size }: WidgetProps) {
  const t = useTranslations('firecallDashboard.kostenersatz');
  const tStatus = useTranslations('kostenersatz.status');
  const format = useFormatter();
  const { firecall, canWrite } = useDashboard();
  const { calculations } = useFirecallKostenersatz(firecall.id);
  const base = `/einsatz/${firecall.id}/kostenersatz`;
  const euro = (value: number) => format.number(value, { style: 'currency', currency: 'EUR' });
  const total = calculations.reduce((sum, c) => sum + c.totalSum, 0);
  return (
    <>
      {canWrite && (
        <WidgetActions>
          <Tooltip title={t('add')}>
            <IconButton
              size="small"
              color="primary"
              component={Link}
              href={`${base}/neu`}
              aria-label={t('add')}
            >
              <AddIcon />
            </IconButton>
          </Tooltip>
        </WidgetActions>
      )}
      <Metric value={euro(total)} label={t('calculations', { count: calculations.length })} />
      {size !== 'S' && (
        <WidgetList>
          {calculations.slice(0, ROWS_M).map((calculation) => (
            <WidgetRow
              key={calculation.id}
              primary={
                <Link href={`${base}/${calculation.id}`}>
                  {calculation.recipient.name || t('noRecipient')}
                </Link>
              }
              secondary={tStatus(getDisplayStatus(calculation))}
              actions={euro(calculation.totalSum)}
            />
          ))}
        </WidgetList>
      )}
    </>
  );
}

export default function KostenersatzWidget({ size }: WidgetProps) {
  const { firecall } = useDashboard();
  return size === 'L' ? (
    <KostenersatzList firecallId={firecall.id} hideTitle />
  ) : (
    <KostenersatzSummary size={size} />
  );
}
