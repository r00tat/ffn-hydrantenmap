'use client';

import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import LinearProgress from '@mui/material/LinearProgress';
import Link from '@mui/material/Link';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { openEricards } from '../../../common/ericards';
import useHazmatDb from '../../../hooks/useHazmatDb';
import { useWidgetSlot, type WidgetProps } from '../dashboardContext';
import { ActionIcon, WidgetEmpty, WidgetList, WidgetRow } from '../widgetUi';

const LIMIT = { S: 2, M: 8, L: 8 };

/** `1203` and `UN 1203` are a number, everything else is a name. */
export function parseHazmatTerm(term: string): { unNumber: string; name: string } {
  const text = term.trim();
  const number = /^(?:un[\s-]*)?(\d{1,4})$/i.exec(text);
  return number ? { unNumber: number[1], name: '' } : { unNumber: '', name: text };
}

/** One field for number and name, the matches right below. */
export default function HazmatSearchWidget({ size }: WidgetProps) {
  const t = useTranslations('firecallDashboard.hazmatSearch');
  const tDashboard = useTranslations('firecallDashboard');
  const tDb = useTranslations('hazmatDb');
  const { expand } = useWidgetSlot();
  const [term, setTerm] = useState('');
  const { unNumber, name } = parseHazmatTerm(term);
  const [records, state] = useHazmatDb(unNumber, name);
  // Never show the substance of an earlier input.
  const matches = state === 'done' ? records : [];
  const shown = matches.slice(0, LIMIT[size]);

  return (
    <>
      <TextField
        fullWidth
        size="small"
        label={t('label')}
        value={term}
        onChange={(event) => setTerm(event.target.value)}
      />
      {state === 'searching' && <LinearProgress sx={{ mt: 1 }} />}
      {state === 'failed' && (
        <Typography variant="body2" color="error" sx={{ mt: 1 }}>
          {tDb('failed')}
        </Typography>
      )}
      {state === 'done' && matches.length === 0 && <WidgetEmpty>{t('none')}</WidgetEmpty>}
      <WidgetList>
        {shown.map((record, index) => (
          <WidgetRow
            key={`${record.unNumber}-${index}`}
            lead={<strong>{record.unNumber}</strong>}
            primary={record.name}
            secondary={
              size !== 'S' &&
              [
                record.resistanceTemperature &&
                  t('resistance', { value: record.resistanceTemperature }),
                record.resistanceTime && t('resistanceTime', { value: record.resistanceTime }),
                record.damage && t('damage', { value: record.damage }),
              ]
                .filter(Boolean)
                .join(' · ')
            }
            actions={
              <ActionIcon
                label={t('ericards', { name: record.name })}
                onClick={() => openEricards(record.unNumber, '')}
              >
                <OpenInNewIcon fontSize="small" />
              </ActionIcon>
            }
          />
        ))}
      </WidgetList>
      {matches.length > shown.length &&
        (size === 'S' ? (
          <Link component="button" variant="body2" onClick={expand}>
            {tDashboard('more', { count: matches.length - shown.length })}
          </Link>
        ) : (
          <WidgetEmpty>{tDashboard('more', { count: matches.length - shown.length })}</WidgetEmpty>
        ))}
    </>
  );
}
