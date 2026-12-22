'use client';

import Chip from '@mui/material/Chip';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemText from '@mui/material/ListItemText';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { geraetLabel } from '../../common/atemschutz';
import {
  DUE_STATUSES,
  formatDay,
  type DueRow,
  type DueStatus,
} from '../../common/atemschutzInspection';

const STATUS_COLOR = {
  defect: 'error',
  overdue: 'error',
  due: 'warning',
  never: 'default',
  ok: 'success',
} as const;

export default function InspectionDueList({ rows }: { rows: DueRow[] }) {
  const t = useTranslations('atemschutz');
  const [filter, setFilter] = useState<DueStatus>();

  if (rows.length === 0) {
    return <Typography color="text.secondary">{t('pruefung.due.empty')}</Typography>;
  }
  const visible = filter ? rows.filter((row) => row.status === filter) : rows;

  return (
    <>
      <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap', mb: 1 }}>
        <Chip
          label={`${t('pruefung.due.all')}: ${rows.length}`}
          variant={filter ? 'outlined' : 'filled'}
          onClick={() => setFilter(undefined)}
        />
        {DUE_STATUSES.map((status) => {
          const count = rows.filter((row) => row.status === status).length;
          return count === 0 ? null : (
            <Chip
              key={status}
              color={STATUS_COLOR[status]}
              variant={filter === status ? 'filled' : 'outlined'}
              label={`${t(`pruefung.due.status.${status}`)}: ${count}`}
              onClick={() => setFilter(filter === status ? undefined : status)}
            />
          );
        })}
      </Stack>
      <List dense>
        {visible.map((row) => (
          <ListItem
            key={`${row.type.id}/${row.geraet.id}`}
            divider
            secondaryAction={
              <Chip
                size="small"
                color={STATUS_COLOR[row.status]}
                label={t(`pruefung.due.status.${row.status}`)}
              />
            }
            sx={{ pr: 18 }}
          >
            <ListItemText
              primary={`${geraetLabel(row.geraet)} · ${row.type.name}`}
              secondary={[
                row.status === 'defect' &&
                  t('pruefung.due.failed', { date: formatDay(row.lastDate) }),
                row.lastPassed && t('pruefung.due.last', { date: formatDay(row.lastPassed) }),
                row.nextDue &&
                  row.status !== 'defect' &&
                  t('pruefung.due.next', { date: formatDay(row.nextDue) }),
              ]
                .filter(Boolean)
                .join(' · ')}
            />
          </ListItem>
        ))}
      </List>
    </>
  );
}
