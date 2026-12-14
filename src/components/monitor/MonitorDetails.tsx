'use client';

import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useFormatter, useTranslations } from 'next-intl';
import { useContext, useMemo } from 'react';
import { crewByVehicle } from '../../common/crewByVehicle';
import type { MonitorDetailsConfig } from '../../common/monitorLink';
import { FirecallContext, useFirecall } from '../../hooks/useFirecall';
import useFirecallLocations from '../../hooks/useFirecallLocations';
import useVehicles from '../../hooks/useVehicles';
import {
  CrewAssignment,
  funktionAbkuerzung,
  Fzg,
} from '../firebase/firestore';

function useTimeText() {
  const format = useFormatter();
  return (value?: string) => {
    if (!value) return '—';
    const time = Date.parse(value);
    return Number.isFinite(time)
      ? format.dateTime(new Date(time), { hour: '2-digit', minute: '2-digit' })
      : value;
  };
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Paper variant="outlined" sx={{ p: 2, minWidth: 0 }}>
      <Typography variant="h5" gutterBottom>
        {title}
      </Typography>
      {children}
    </Paper>
  );
}

function FirecallSection() {
  const t = useTranslations('monitor');
  const format = useFormatter();
  const firecall = useFirecall();
  const { locations } = useFirecallLocations();
  const date = firecall.date ? Date.parse(firecall.date) : NaN;

  return (
    <Section title={t('sections.firecall')}>
      <Typography variant="h4" sx={{ fontWeight: 700 }}>
        {firecall.name}
      </Typography>
      {Number.isFinite(date) && (
        <Typography variant="h6" color="text.secondary">
          {format.dateTime(new Date(date), {
            dateStyle: 'medium',
            timeStyle: 'short',
          })}
        </Typography>
      )}
      {firecall.description && (
        <Typography variant="h6" sx={{ whiteSpace: 'pre-wrap', mt: 1 }}>
          {firecall.description}
        </Typography>
      )}
      {locations.length > 0 && (
        <Box sx={{ mt: 2 }}>
          <Typography variant="subtitle1" color="text.secondary">
            {t('locations')}
          </Typography>
          {locations.map((loc) => (
            <Typography key={loc.id} variant="h6">
              {[loc.name, [loc.street, loc.number].filter(Boolean).join(' '), loc.city]
                .filter(Boolean)
                .join(', ')}
            </Typography>
          ))}
        </Box>
      )}
    </Section>
  );
}

function CrewList({ crew }: { crew: CrewAssignment[] }) {
  return (
    <Stack spacing={0.5}>
      {crew.map((person) => (
        <Stack
          key={person.id ?? person.recipientId}
          direction="row"
          spacing={1}
          sx={{ alignItems: 'center' }}
        >
          <Chip
            size="small"
            label={funktionAbkuerzung(person.funktion)}
            sx={{ minWidth: 48, fontWeight: 700 }}
          />
          <Typography variant="h6">{person.name}</Typography>
        </Stack>
      ))}
    </Stack>
  );
}

function CrewSection() {
  const t = useTranslations('monitor');
  const { crewAssignments } = useContext(FirecallContext);
  const { vehicles } = useVehicles();
  const grouped = useMemo(
    () => crewByVehicle<Fzg>(vehicles, crewAssignments),
    [vehicles, crewAssignments],
  );

  return (
    <Section title={t('sections.crew')}>
      {grouped.vehicles.length === 0 && grouped.unassigned.length === 0 && (
        <Typography color="text.secondary">{t('noCrew')}</Typography>
      )}
      <Box
        sx={{
          display: 'grid',
          gap: 2,
          gridTemplateColumns: 'repeat(auto-fill, minmax(16rem, 1fr))',
        }}
      >
        {grouped.vehicles.map(({ vehicle, crew }) => (
          <Box key={vehicle.id}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'baseline' }}>
              <Typography variant="h5" sx={{ fontWeight: 700 }}>
                {vehicle.name}
              </Typography>
              <Typography variant="h6" color="text.secondary">
                {t('persons', { count: crew.length })}
              </Typography>
            </Stack>
            {crew.length > 0 ? (
              <CrewList crew={crew} />
            ) : (
              <Typography color="text.secondary">{t('noCrewOnVehicle')}</Typography>
            )}
          </Box>
        ))}
        {grouped.unassigned.length > 0 && (
          <Box>
            <Typography variant="h5" sx={{ fontWeight: 700 }}>
              {t('withoutVehicle')}
            </Typography>
            <CrewList crew={grouped.unassigned} />
          </Box>
        )}
      </Box>
    </Section>
  );
}

function VehiclesSection() {
  const t = useTranslations('monitor');
  const timeText = useTimeText();
  const { vehicles } = useVehicles();

  return (
    <Section title={t('sections.vehicles')}>
      {vehicles.length === 0 ? (
        <Typography color="text.secondary">{t('noVehicles')}</Typography>
      ) : (
        <Box
          component="table"
          sx={{
            width: '100%',
            borderCollapse: 'collapse',
            '& th, & td': { textAlign: 'left', py: 0.5, pr: 2 },
            '& th': { color: 'text.secondary', fontWeight: 400 },
            '& td': { fontSize: '1.25rem' },
          }}
        >
          <thead>
            <tr>
              <th>{t('vehicle')}</th>
              <th>{t('alarmierung')}</th>
              <th>{t('eintreffen')}</th>
              <th>{t('abruecken')}</th>
            </tr>
          </thead>
          <tbody>
            {vehicles.map((vehicle) => (
              <tr key={vehicle.id}>
                <td>
                  <strong>{vehicle.name}</strong>
                  {vehicle.fw ? ` (${vehicle.fw})` : ''}
                </td>
                <td>{timeText(vehicle.alarmierung)}</td>
                <td>{timeText(vehicle.eintreffen)}</td>
                <td>{timeText(vehicle.abruecken)}</td>
              </tr>
            ))}
          </tbody>
        </Box>
      )}
    </Section>
  );
}

const SECTION_COMPONENTS = {
  firecall: FirecallSection,
  crew: CrewSection,
  vehicles: VehiclesSection,
} as const;

export default function MonitorDetails({
  config,
}: {
  config: MonitorDetailsConfig;
}) {
  return (
    <Box
      sx={{
        p: 2,
        height: '100%',
        overflow: 'auto',
        display: 'grid',
        gap: 2,
        alignContent: 'start',
        gridTemplateColumns: 'repeat(auto-fit, minmax(22rem, 1fr))',
      }}
    >
      {config.sections.map((section) => {
        const Component = SECTION_COMPONENTS[section];
        return <Component key={section} />;
      })}
    </Box>
  );
}
