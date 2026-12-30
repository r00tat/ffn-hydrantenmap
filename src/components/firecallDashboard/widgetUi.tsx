'use client';

import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import Link from '@mui/material/Link';
import Portal from '@mui/material/Portal';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useFormatter, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { parseTimestamp } from '../../common/time-format';
import { useWidgetSlot } from './dashboardContext';

/** Buttons in the header of the widget, next to its title. */
export function WidgetActions({ children }: { children: ReactNode }) {
  const { actionsElement } = useWidgetSlot();
  return actionsElement ? (
    <Portal container={actionsElement}>{children}</Portal>
  ) : (
    <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>{children}</Box>
  );
}

export function ActionIcon({
  label,
  onClick,
  children,
  color = 'primary',
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  color?: 'primary' | 'default' | 'error';
}) {
  return (
    <Tooltip title={label}>
      <IconButton size="small" color={color} aria-label={label} onClick={onClick}>
        {children}
      </IconButton>
    </Tooltip>
  );
}

/** The one number of a small widget with what it counts. */
export function Metric({
  value,
  label,
  color,
}: {
  value: ReactNode;
  label?: ReactNode;
  color?: string;
}) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography
        component="div"
        sx={{ fontSize: '1.6rem', fontWeight: 700, lineHeight: 1.15, color }}
      >
        {value}
      </Typography>
      {label && (
        <Typography variant="body2" color="text.secondary" component="div">
          {label}
        </Typography>
      )}
    </Box>
  );
}

export function WidgetEmpty({ children }: { children: ReactNode }) {
  return (
    <Typography variant="body2" color="text.secondary">
      {children}
    </Typography>
  );
}

/** Line below a shortened list; a click opens the whole section in place. */
export function WidgetMore({ children }: { children: ReactNode }) {
  const { expand } = useWidgetSlot();
  return (
    <Link component="button" variant="body2" onClick={expand} sx={{ textAlign: 'left' }}>
      {children}
    </Link>
  );
}

export function WidgetList({ children }: { children: ReactNode }) {
  return (
    <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0 }}>
      {children}
    </Box>
  );
}

/** One line of a list: lead (time, state), text, actions on the right. */
export function WidgetRow({
  lead,
  primary,
  secondary,
  actions,
}: {
  lead?: ReactNode;
  primary: ReactNode;
  secondary?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <Box
      component="li"
      sx={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        columnGap: 1,
        py: 0.5,
        borderTop: 1,
        borderColor: 'divider',
        '&:first-of-type': { borderTop: 0 },
      }}
    >
      {lead}
      <Box sx={{ flex: '1 1 120px', minWidth: 0 }}>
        <Typography variant="body2" component="div" noWrap>
          {primary}
        </Typography>
        {secondary && (
          <Typography variant="caption" color="text.secondary" component="div" noWrap>
            {secondary}
          </Typography>
        )}
      </Box>
      {actions && <Box sx={{ display: 'flex', alignItems: 'center', ml: 'auto' }}>{actions}</Box>}
    </Box>
  );
}

/** Time of day of a stored timestamp, `–` without one. */
export function useTimeOfDay(): (timestamp?: string) => string {
  const format = useFormatter();
  return (timestamp) => {
    const time = parseTimestamp(timestamp);
    return time
      ? format.dateTime(time.toDate(), { hour: '2-digit', minute: '2-digit' })
      : '–';
  };
}

/** `350 m` or `3.2 km` in the notation of the language. */
export function useDistance(): (meters: number) => string {
  const t = useTranslations('firecallDashboard.nearby');
  const format = useFormatter();
  return (meters) =>
    meters < 1000
      ? t('metres', { value: Math.round(meters) })
      : t('kilometres', {
          value: format.number(meters / 1000, { maximumFractionDigits: 1 }),
        });
}
