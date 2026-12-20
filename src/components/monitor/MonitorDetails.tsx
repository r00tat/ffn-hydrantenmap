'use client';

import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { useFormatter, useTranslations } from 'next-intl';
import { type ComponentProps, type ComponentType, useContext, useMemo } from 'react';
import { crewByVehicle } from '../../common/crewByVehicle';
import type { CrewDisplayRules } from '../../common/crewProposal/crewDisplay';
import { sortByDispatchOrder } from '../../common/crewProposal/dispatchOrder';
import { vehicleSeats } from '../../common/crewProposal/proposalInput';
import { countQualifications } from '../../common/crewQualificationCounts';
import CrewQualificationSummary from '../crew/CrewQualificationSummary';
import VehicleCrewSummary from '../crew/VehicleCrewSummary';
import type { MonitorDetailSection, MonitorDetailsConfig } from '../../common/monitorLink';
import { nimmtBesatzung } from '../../common/vehicle-utils';
import { sortVehiclesOwnFirst } from '../../common/vehicleGroups';
import { FirecallContext, useFirecall } from '../../hooks/useFirecall';
import useFirecallLocations from '../../hooks/useFirecallLocations';
import useOwnFleet from '../../hooks/useOwnFleet';
import useVehicles from '../../hooks/useVehicles';
import { Fzg } from '../firebase/firestore';
import MonitorCrewList from './MonitorCrewList';
import MonitorPanel from './MonitorPanel';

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

/**
 * Einsatzdaten wie die Kachel „letzter Alarm" bei BlaulichtSMS: oben die
 * Zeit, darunter groß der Alarmtext, zuletzt die Einsatzorte.
 */
function FirecallSection() {
  const t = useTranslations('monitor');
  const format = useFormatter();
  const firecall = useFirecall();
  const { locations } = useFirecallLocations();
  const date = firecall.date ? Date.parse(firecall.date) : NaN;

  return (
    <MonitorPanel title={t('sections.firecall')}>
      {/* Der Name steht schon in der Kopfleiste; hier nur die Zeit, wie
          bei BlaulichtSMS über dem Alarmtext. */}
      {Number.isFinite(date) && (
        <Box sx={{ textAlign: 'center' }}>
          <Typography sx={{ fontSize: '1.3em' }} color="text.secondary">
            {format.dateTime(new Date(date), {
              dateStyle: 'medium',
              timeStyle: 'short',
            })}
          </Typography>
          <Box
            component="hr"
            sx={{ border: 0, height: '1px', bgcolor: 'divider', width: '80%', my: 1 }}
          />
        </Box>
      )}
      {firecall.description && (
        <Typography sx={{ fontSize: '1.8em', lineHeight: 1.2, whiteSpace: 'pre-wrap' }}>
          {firecall.description}
        </Typography>
      )}
      {locations.length > 0 && (
        <Box sx={{ mt: 2 }}>
          <Typography color="text.secondary">{t('locations')}</Typography>
          {locations.map((loc) => (
            <Typography key={loc.id} sx={{ fontSize: '1.2em' }}>
              {[loc.name, [loc.street, loc.number].filter(Boolean).join(' '), loc.city]
                .filter(Boolean)
                .join(', ')}
            </Typography>
          ))}
        </Box>
      )}
    </MonitorPanel>
  );
}

/**
 * Name, daneben Personenzahl und Funktionen — gestaltet wie die
 * Fahrzeug-Überschriften der Einteilung: fett in der Primärfarbe mit kräftiger
 * Linie darunter, damit sich die Fahrzeuge auf einen Blick trennen lassen.
 * „Ohne Fahrzeug“ bleibt grau mit neutraler Linie.
 */
function VehicleHeading({
  name,
  summary,
  unassigned = false,
}: {
  name: string;
  summary: ComponentProps<typeof VehicleCrewSummary>;
  unassigned?: boolean;
}) {
  return (
    <Typography
      component="h3"
      data-unassigned={unassigned}
      color={unassigned ? 'text.secondary' : 'primary'}
      sx={{
        fontSize: '1.5em',
        fontWeight: 700,
        lineHeight: 1.3,
        mb: 1,
        pb: 0.5,
        borderBottom: 3,
        borderColor: unassigned ? 'divider' : 'primary.main',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        columnGap: 1,
      }}
    >
      <span data-testid="group-name">{name}</span>
      <span aria-hidden>·</span>
      <VehicleCrewSummary large {...summary} />
    </Typography>
  );
}

interface SectionProps {
  crewDisplay?: CrewDisplayRules;
  /** `MonitorDetailsConfig.hideCrewQualifications`. */
  hideCrewQualifications?: boolean;
}

function CrewSection({ crewDisplay, hideCrewQualifications }: SectionProps) {
  const t = useTranslations('monitor');
  const { crewAssignments } = useContext(FirecallContext);
  const firecall = useFirecall();
  const { vehicles } = useVehicles();
  const fleet = useOwnFleet();
  // Reihenfolge wie in der Fahrzeugeinteilung: die Fahrzeuge der
  // Ausrückeordnung vorne, wie dort gereiht; sonst wie im Besatzungs-Board
  // eigene vorne, fremde nach Feuerwehr (`groupVehiclesByFw`).
  const dispatchOrder = firecall.dispatchOrder;
  const grouped = useMemo(
    () =>
      crewByVehicle<Fzg>(
        sortByDispatchOrder(
          sortVehiclesOwnFirst(vehicles, fleet),
          (v) => v.name,
          dispatchOrder,
        ),
        crewAssignments,
      ),
    [vehicles, fleet, crewAssignments, dispatchOrder],
  );
  const total =
    grouped.unassigned.length + grouped.vehicles.reduce((sum, { crew }) => sum + crew.length, 0);
  // Funktionsübersicht über alle, die der Monitor zeigt: Zusagen aus
  // BlaulichtSMS und Einträge von Hand.
  const qualificationCounts = useMemo(
    () =>
      countQualifications([
        ...grouped.unassigned,
        ...grouped.vehicles.flatMap(({ crew }) => crew),
      ]),
    [grouped],
  );

  return (
    <MonitorPanel
      title={t('sections.crew')}
      action={total > 0 ? t('persons', { count: total }) : undefined}
    >
      {grouped.vehicles.length === 0 && grouped.unassigned.length === 0 && (
        <Typography color="text.secondary">{t('noCrew')}</Typography>
      )}
      <CrewQualificationSummary
        counts={qualificationCounts}
        label={t('qualificationSummary')}
        sx={{ mb: 2 }}
      />
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        {grouped.vehicles.map(({ vehicle, crew }) => (
          <Box key={vehicle.id} data-testid="monitor-vehicle-group">
            <VehicleHeading
              name={vehicle.name}
              summary={{
                testId: `vehicle-summary-${vehicle.id}`,
                crew,
                // Anhänger und Aufbauten nehmen niemanden auf: nichts offen.
                ...(nimmtBesatzung(vehicle) && {
                  seats: vehicleSeats(vehicle, crewDisplay),
                  replacedBy: crewDisplay?.replacedBy ?? {},
                  // Nur die Funktionen, die das Fahrzeug laut Regel vorsieht.
                  provided: crewDisplay?.funktionen?.[vehicle.name],
                }),
              }}
            />
            {crew.length > 0 ? (
              <MonitorCrewList crew={crew} showQualifications={!hideCrewQualifications} />
            ) : (
              <Typography color="text.secondary">{t('noCrewOnVehicle')}</Typography>
            )}
          </Box>
        ))}
        {grouped.unassigned.length > 0 && (
          <Box data-testid="monitor-vehicle-group">
            <VehicleHeading
              unassigned
              name={t('withoutVehicle')}
              summary={{ testId: 'vehicle-summary-none', crew: grouped.unassigned }}
            />
            <MonitorCrewList crew={grouped.unassigned} />
          </Box>
        )}
      </Box>
    </MonitorPanel>
  );
}

function VehiclesSection() {
  const t = useTranslations('monitor');
  const timeText = useTimeText();
  const { vehicles } = useVehicles();

  return (
    <MonitorPanel title={t('sections.vehicles')}>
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
            '& td': { fontSize: '1.15em' },
            '& tbody tr + tr td': { borderTop: 1, borderColor: 'divider' },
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
                  {vehicle.name}
                  {vehicle.fw && (
                    <Box component="span" sx={{ color: 'text.secondary' }}>
                      {` (${vehicle.fw})`}
                    </Box>
                  )}
                </td>
                <td>{timeText(vehicle.alarmierung)}</td>
                <td>{timeText(vehicle.eintreffen)}</td>
                <td>{timeText(vehicle.abruecken)}</td>
              </tr>
            ))}
          </tbody>
        </Box>
      )}
    </MonitorPanel>
  );
}

const SECTION_COMPONENTS: Record<MonitorDetailSection, ComponentType<SectionProps>> = {
  firecall: FirecallSection,
  crew: CrewSection,
  vehicles: VehiclesSection,
};

function Column({
  sections,
  crewDisplay,
  hideCrewQualifications,
}: SectionProps & { sections: MonitorDetailSection[] }) {
  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: 1.5,
        minWidth: 0,
        minHeight: 0,
        // Jede Kachel so hoch wie ihr Inhalt, die letzte füllt die Spalte;
        // reicht die Höhe nicht, scrollt die Kachel selbst.
        '& > *': { flex: '0 1 auto', minHeight: 0 },
        '& > *:last-of-type': { flexGrow: 1 },
      }}
    >
      {sections.map((section) => {
        const Component = SECTION_COMPONENTS[section];
        return (
          <Component
            key={section}
            crewDisplay={crewDisplay}
            hideCrewQualifications={hideCrewQualifications}
          />
        );
      })}
    </Box>
  );
}

/**
 * Detailansicht in Kacheln wie das BlaulichtSMS-Dashboard. Die Mannschaft
 * ist bei einem großen Einsatz der längste Teil (25 Personen und mehr) und
 * bekommt deshalb eine eigene, breite Spalte; Einsatz und Fahrzeuge stehen
 * daneben untereinander. Steht die Mannschaft in der Konfiguration vor den
 * anderen Abschnitten, liegt ihre Spalte links, sonst rechts.
 */
export default function MonitorDetails({
  config,
  crewDisplay,
}: SectionProps & { config: MonitorDetailsConfig }) {
  const { sections, hideCrewQualifications } = config;
  const crewIndex = sections.indexOf('crew');
  const others = sections.filter((section) => section !== 'crew');

  if (crewIndex < 0 || others.length === 0) {
    return (
      <Box sx={{ p: 1.5, height: '100%' }}>
        <Column
          sections={sections}
          crewDisplay={crewDisplay}
          hideCrewQualifications={hideCrewQualifications}
        />
      </Box>
    );
  }

  const crewFirst = crewIndex === 0;
  return (
    <Box
      sx={{
        p: 1.5,
        height: '100%',
        display: 'grid',
        gap: 1.5,
        gridTemplateColumns: crewFirst
          ? 'minmax(0, 2fr) minmax(20rem, 1fr)'
          : 'minmax(20rem, 1fr) minmax(0, 2fr)',
      }}
    >
      {crewFirst && (
        <Column
          sections={['crew']}
          crewDisplay={crewDisplay}
          hideCrewQualifications={hideCrewQualifications}
        />
      )}
      <Column sections={others} />
      {!crewFirst && (
        <Column
          sections={['crew']}
          crewDisplay={crewDisplay}
          hideCrewQualifications={hideCrewQualifications}
        />
      )}
    </Box>
  );
}
