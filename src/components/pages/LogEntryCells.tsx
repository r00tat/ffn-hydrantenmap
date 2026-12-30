'use client';

import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { ReactNode } from 'react';

/** Splits "30.12.2026 10:05:00"; the seconds stay in the tooltip. */
export function splitLogTime(datum = ''): { date: string; time: string } {
  const [date = '', time = ''] = datum.split(' ');
  return { date, time: time.slice(0, 5) };
}

/** Time of an entry: the time stands out, within a firecall the day rarely changes. */
export function LogTime({ datum }: { datum?: string }) {
  const { date, time } = splitLogTime(datum);
  return (
    <Box title={datum} sx={{ whiteSpace: 'nowrap' }}>
      <Typography variant="body2" sx={{ fontWeight: 600 }}>
        {time || date}
      </Typography>
      {time && (
        <Typography variant="caption" color="text.secondary">
          {date}
        </Typography>
      )}
    </Box>
  );
}

/** "Einsatzleiter → LSZ", with only one of them just the name. */
export function LogContacts({ von, an }: { von?: string; an?: string }) {
  if (!von && !an) return null;
  return (
    <Typography variant="body2">
      {von}
      {an && ` → ${an}`}
    </Typography>
  );
}

/** Title in bold, the text below it with its own line breaks. */
export function LogText({
  name,
  beschreibung,
  marks,
  children,
}: {
  name?: string;
  beschreibung?: string;
  /** Small marks behind the title. */
  marks?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <>
      <Typography
        variant="body2"
        component="div"
        sx={{ fontWeight: 600, whiteSpace: 'pre-line' }}
      >
        {name}
        {marks}
      </Typography>
      {beschreibung && (
        <Typography variant="body2" component="div" sx={{ whiteSpace: 'pre-line' }}>
          {beschreibung}
        </Typography>
      )}
      {children}
    </>
  );
}
