'use client';

import CloseIcon from '@mui/icons-material/Close';
import Alert from '@mui/material/Alert';
import Badge from '@mui/material/Badge';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { dispatchVehicles, DispatchVehicle } from '../../common/crewDispatch';
import { confirmedCrewAssignments, confirmedRecipientsKey } from '../../common/crewMerge';
import { CREW_FUNKTION_COLORS } from '../../common/crewFunktionColors';
import { nimmtBesatzung } from '../../common/vehicle-utils';
import { sortVehiclesOwnFirst } from '../../common/vehicleGroups';
import useCrewAssignments from '../../hooks/useCrewAssignments';
import { useFirecall } from '../../hooks/useFirecall';
import useFirecallAlarms from '../../hooks/useFirecallAlarms';
import useFirecallItemAdd from '../../hooks/useFirecallItemAdd';
import useFirecallItemUpdate from '../../hooks/useFirecallItemUpdate';
import useFirecallWriteAccess from '../../hooks/useFirecallWriteAccess';
import useOwnFleet from '../../hooks/useOwnFleet';
import { useKostenersatzVehicles } from '../../hooks/useKostenersatzVehicles';
import useVehicles from '../../hooks/useVehicles';
import CrewQualificationChips from '../crew/CrewQualificationChips';
import ConfirmDialog from '../dialogs/ConfirmDialog';
import {
  CrewAssignment,
  CrewQualification,
  CREW_FUNKTIONEN,
  CrewFunktion,
  firecallAlarmIds,
  funktionAbkuerzung,
  Fzg,
} from '../firebase/firestore';

/**
 * Größe einer Schaltfläche: deutlich über dem Mindestmaß von 48 px, weil am
 * Tablet in der Halle mit Handschuhen und im Stehen getippt wird.
 */
const TOUCH = { minHeight: 64, minWidth: 88, fontSize: '1.15rem', px: 2 };

/** Wie oft die Zusagen aus BlaulichtSMS nachgeladen werden. */
const ALARM_REFRESH_MS = 30_000;

const DEFAULT_FUNKTION: CrewFunktion = 'Feuerwehrmann';

/** Die Funktionen als Schaltflächen; FM ist die Vorgabe und braucht keine. */
const SELECTABLE_FUNKTIONEN = CREW_FUNKTIONEN.filter((funktion) => funktion !== DEFAULT_FUNKTION);

/**
 * Eine Person als kompakte Karte: Name und Qualifikationen aus BlaulichtSMS
 * oben, darunter je aktivem Fahrzeug eine Schaltfläche bzw. nach der
 * Zuordnung Fahrzeug, Funktion und ein X zum Abnehmen. Bei 25 Personen soll
 * die Mannschaft die Seite füllen, nicht die Fahrzeuge.
 */
function PersonRow({
  person,
  vehicles,
  readOnly,
  dimmed,
  onAssign,
  onFunktion,
  onUnassign,
}: {
  person: CrewAssignment;
  vehicles: Fzg[];
  readOnly: boolean;
  /** Vom Filter abgeblendet: bleibt an ihrem Platz und bedienbar. */
  dimmed: boolean;
  onAssign: (vehicle: Fzg) => void;
  onFunktion: (funktion: CrewFunktion) => void;
  onUnassign: () => void;
}) {
  const t = useTranslations('crewDispatch');
  const assigned = vehicles.find((v) => v.id === person.vehicleId);

  return (
    <Paper
      variant="outlined"
      data-testid="dispatch-person"
      data-dimmed={dimmed || undefined}
      sx={{
        p: 1,
        display: 'flex',
        flexDirection: 'column',
        gap: 1,
        borderColor: assigned ? 'primary.main' : undefined,
        borderWidth: assigned ? 2 : 1,
        transition: 'opacity 150ms, filter 150ms',
        ...(dimmed && { opacity: 0.35, filter: 'grayscale(1)' }),
      }}
    >
      <Stack
        direction="row"
        sx={{ alignItems: 'center', flexWrap: 'wrap', columnGap: 1, rowGap: 0.5 }}
      >
        <Typography variant="h6" sx={{ fontWeight: 500, mr: 'auto' }}>
          {person.name}
        </Typography>
        <CrewQualificationChips qualifications={person.qualifications} />
      </Stack>
      <Stack direction="row" sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
        {assigned ? (
          <>
            {/* Das X zum Abnehmen sitzt im Fahrzeug-Chip: eine eigene
                Schaltfläche in Tippgröße kostete bei vielen Personen eine
                ganze Zeile. */}
            <Chip
              color="primary"
              label={assigned.name}
              // Der ganze Chip nimmt ab, nicht nur das X: Der Name ist die
              // größere Fläche zum Tippen.
              onClick={readOnly ? undefined : onUnassign}
              onDelete={readOnly ? undefined : onUnassign}
              deleteIcon={
                <CloseIcon aria-label={t('unassign')} titleAccess={t('unassign')} />
              }
              sx={{
                ...TOUCH,
                fontWeight: 700,
                '& .MuiChip-deleteIcon': { fontSize: 32, mr: 0.5 },
              }}
            />
            {/* Ein zweiter Tipp auf die gewählte Funktion setzt auf FM zurück. */}
            <ToggleButtonGroup
              exclusive
              value={person.funktion === DEFAULT_FUNKTION ? null : person.funktion}
              onChange={(_, funktion: CrewFunktion | null) =>
                onFunktion(funktion ?? DEFAULT_FUNKTION)
              }
              disabled={readOnly}
              aria-label={t('funktion')}
            >
              {SELECTABLE_FUNKTIONEN.map((funktion) => (
                <Tooltip key={funktion} title={funktion}>
                  <ToggleButton
                    value={funktion}
                    sx={{
                      ...TOUCH,
                      '&.Mui-selected, &.Mui-selected:hover': CREW_FUNKTION_COLORS[funktion] ?? {},
                    }}
                  >
                    {funktionAbkuerzung(funktion)}
                  </ToggleButton>
                </Tooltip>
              ))}
            </ToggleButtonGroup>
          </>
        ) : vehicles.length === 0 ? (
          <Typography color="text.secondary">{t('activateFirst')}</Typography>
        ) : (
          vehicles.map((vehicle) => (
            <Button
              key={vehicle.id}
              variant="outlined"
              disabled={readOnly}
              onClick={() => onAssign(vehicle)}
              sx={TOUCH}
            >
              {vehicle.name}
            </Button>
          ))
        )}
      </Stack>
    </Paper>
  );
}

/**
 * Die Qualifikationen aller Zusagen, je Kürzel einmal, in der Reihenfolge von
 * BlaulichtSMS.
 */
export function filterQualifications(persons: readonly CrewAssignment[]): CrewQualification[] {
  const byShortForm = new Map<string, CrewQualification>();
  for (const q of persons.flatMap((p) => p.qualifications ?? [])) {
    if (!byShortForm.has(q.shortForm)) byShortForm.set(q.shortForm, q);
  }
  return [...byShortForm.values()].sort(
    (a, b) => a.order - b.order || a.shortForm.localeCompare(b.shortForm, 'de'),
  );
}

/**
 * Filter nach Qualifikation (ATS, RLF, TLF …). Er blendet nur ab, statt
 * auszublenden oder umzusortieren: Die Karten bleiben, wo man sie kennt.
 */
function QualificationFilter({
  options,
  selected,
  onToggle,
  onReset,
}: {
  options: CrewQualification[];
  selected: ReadonlySet<string>;
  onToggle: (shortForm: string) => void;
  onReset: () => void;
}) {
  const t = useTranslations('crewDispatch');
  return (
    <Stack
      role="group"
      aria-label={t('filter')}
      direction="row"
      sx={{ flexWrap: 'wrap', gap: 1, alignItems: 'center' }}
    >
      <Chip
        label={t('filterAll')}
        onClick={onReset}
        aria-pressed={selected.size === 0}
        variant={selected.size === 0 ? 'filled' : 'outlined'}
        sx={{ height: 48, minWidth: 64, fontSize: '1.05rem' }}
      />
      {options.map((q) => {
        const active = selected.has(q.shortForm);
        return (
          <Chip
            key={q.shortForm}
            label={q.shortForm}
            title={q.name}
            onClick={() => onToggle(q.shortForm)}
            aria-pressed={active}
            variant={active ? 'filled' : 'outlined'}
            sx={{
              height: 48,
              minWidth: 64,
              fontSize: '1.05rem',
              borderRadius: 1,
              borderWidth: 2,
              borderColor: q.backgroundColor,
              ...(active && {
                backgroundColor: q.backgroundColor,
                color: q.color,
                '&:hover': { backgroundColor: q.backgroundColor },
              }),
            }}
          />
        );
      })}
    </Stack>
  );
}

/**
 * Die Fahrzeuge: am breiten Bildschirm eine schmale Spalte rechts, am
 * Tablet im Hochformat eine Leiste über der Mannschaft — sie sollen der
 * Mannschaft keinen Platz wegnehmen.
 */
function VehicleColumn({
  entries,
  crewCount,
  readOnly,
  onActivate,
  onDeactivate,
}: {
  entries: DispatchVehicle<Fzg>[];
  crewCount: (vehicleId?: string) => number;
  readOnly: boolean;
  onActivate: (name: string) => void;
  onDeactivate: (vehicle: Fzg) => void;
}) {
  const t = useTranslations('crewDispatch');
  return (
    <Stack spacing={1}>
      <Typography variant="h6">{t('vehicles')}</Typography>
      <Typography
        variant="body2"
        color="text.secondary"
        sx={{ display: { xs: 'none', md: 'block' } }}
      >
        {t('vehiclesHint')}
      </Typography>
      <Box
        sx={{
          display: 'flex',
          flexDirection: { xs: 'row', md: 'column' },
          flexWrap: 'wrap',
          gap: 1,
        }}
      >
        {entries.map((entry, index) => (
          <Badge
            key={entry.vehicle?.id ?? `${entry.name}-${index}`}
            color="secondary"
            badgeContent={entry.active ? crewCount(entry.vehicle?.id) : 0}
            sx={{ display: { xs: 'inline-flex', md: 'block' } }}
          >
            <Button
              variant={entry.active ? 'contained' : 'outlined'}
              disabled={readOnly}
              onClick={() =>
                entry.active && entry.vehicle ? onDeactivate(entry.vehicle) : onActivate(entry.name)
              }
              sx={{
                ...TOUCH,
                justifyContent: 'flex-start',
                width: { md: '100%' },
              }}
            >
              {entry.name}
            </Button>
          </Badge>
        ))}
      </Box>
    </Stack>
  );
}

/**
 * Fahrzeugeinteilung für das Tablet in der Halle (docs/monitor-einbindung.md,
 * Abschnitt „Einteilung am Tablet"). Rechts die Fahrzeuge zum Aktivieren,
 * links die Personen, die in BlaulichtSMS zugesagt haben, mit einer
 * Schaltfläche je aktivem Fahrzeug. Die Zusagen werden laufend nachgeladen;
 * Personen ohne Zusage lassen sich hier nicht nachtragen, dafür bleibt das
 * Besatzungs-Board der Einsatzübersicht. Nach der
 * Zuordnung lässt sich die Funktion setzen oder das Fahrzeug wieder abnehmen.
 *
 * Schreibt dieselben Daten wie die Besatzung in der Einsatzübersicht
 * (`CrewAssignmentBoard`): Zuordnungen in `call/{id}/crew`, Fahrzeuge als
 * Elemente des Einsatzes. Der Monitor liest beides.
 */
export default function CrewDispatch() {
  const t = useTranslations('crewDispatch');
  const firecall = useFirecall();
  const hasFirecall = firecall.id !== 'unknown';
  const canWrite = useFirecallWriteAccess();
  const readOnly = !canWrite;
  const { crewAssignments, syncFromAlarms, assignVehicle, updateFunktion } = useCrewAssignments();
  const hasAlarm = hasFirecall && firecallAlarmIds(firecall).length > 0;
  const alarms = useFirecallAlarms(hasFirecall ? firecall : undefined, {
    refreshMs: ALARM_REFRESH_MS,
  });
  const { vehicles } = useVehicles();
  const { vehicles: catalogue } = useKostenersatzVehicles();
  const addFirecallItem = useFirecallItemAdd();
  const updateFirecallItem = useFirecallItemUpdate();
  const [toDeactivate, setToDeactivate] = useState<Fzg | undefined>();
  const [filter, setFilter] = useState<ReadonlySet<string>>(() => new Set());
  const toggleFilter = useCallback(
    (shortForm: string) =>
      setFilter((current) => {
        const next = new Set(current);
        if (!next.delete(shortForm)) next.add(shortForm);
        return next;
      }),
    [],
  );

  // Zusagen aus BlaulichtSMS in die Besatzung übernehmen, wie im
  // Besatzungs-Board der Einsatzübersicht — erneut, sobald beim Nachladen
  // jemand neu zugesagt hat.
  const alarmKey = `${(alarms ?? [])
    .map((a) => a.alarmId)
    .sort()
    .join(',')}|${confirmedRecipientsKey(alarms)}`;
  const syncedKey = useRef<string | null>(null);
  useEffect(() => {
    if (!canWrite || !alarms?.length || syncedKey.current === alarmKey) return;
    syncedKey.current = alarmKey;
    void syncFromAlarms(alarms);
  }, [alarms, alarmKey, canWrite, syncFromAlarms]);

  // Alphabetisch statt nach Zuordnung: Auf dem Tablet springt sonst die Zeile
  // weg, die man gerade antippt.
  const persons = useMemo(
    () =>
      [...confirmedCrewAssignments(crewAssignments, alarms)].sort((a, b) =>
        a.name.localeCompare(b.name, 'de'),
      ),
    [crewAssignments, alarms],
  );
  const fleet = useOwnFleet();
  // Dieselbe Reihenfolge wie das Besatzungs-Board: eigene Fahrzeuge vorne,
  // fremde nach Feuerwehr (`groupVehiclesByFw`).
  const crewVehicles = useMemo(
    () =>
      sortVehiclesOwnFirst(
        vehicles.filter((v) => v.id && nimmtBesatzung(v)),
        fleet,
      ),
    [vehicles, fleet],
  );
  const filterOptions = useMemo(() => filterQualifications(persons), [persons]);
  const entries = useMemo(() => dispatchVehicles(catalogue, vehicles), [catalogue, vehicles]);
  const crewCount = useCallback(
    (vehicleId?: string) =>
      vehicleId ? crewAssignments.filter((a) => a.vehicleId === vehicleId).length : 0,
    [crewAssignments],
  );

  const activate = useCallback(
    (name: string) => {
      addFirecallItem({
        type: 'vehicle',
        name,
        fw: 'Neusiedl am See',
        datum: new Date().toISOString(),
        alarmierung: new Date().toISOString(),
        lat: firecall.lat ?? 0,
        lng: firecall.lng ?? 0,
      } as Fzg);
    },
    [addFirecallItem, firecall.lat, firecall.lng],
  );

  // Wie im Besatzungs-Board: Die Mannschaft bleibt, sie fällt auf „ohne
  // Fahrzeug" zurück; das Fahrzeug wird weich gelöscht.
  const deactivate = useCallback(
    async (confirmed: boolean) => {
      const vehicle = toDeactivate;
      setToDeactivate(undefined);
      if (!confirmed || !vehicle?.id) return;
      await Promise.all(
        crewAssignments
          .filter((a) => a.vehicleId === vehicle.id && a.id)
          .map((a) => assignVehicle(a.id!, null, '')),
      );
      await updateFirecallItem({ ...vehicle, deleted: true });
    },
    [assignVehicle, crewAssignments, toDeactivate, updateFirecallItem],
  );

  if (!hasFirecall) {
    return (
      <Box sx={{ p: 2 }}>
        <Alert severity="info">{t('noFirecall')}</Alert>
      </Box>
    );
  }

  const unassignedCount = persons.filter(
    (p) => !crewVehicles.some((v) => v.id === p.vehicleId),
  ).length;

  return (
    <Box
      sx={{
        p: 2,
        display: 'grid',
        gap: 2,
        gridTemplateColumns: { xs: '1fr', md: '1fr 13rem' },
        alignItems: 'start',
      }}
    >
      <Stack spacing={1} sx={{ order: { xs: 2, md: 1 }, minWidth: 0 }}>
        <Stack direction="row" spacing={2} sx={{ alignItems: 'baseline' }}>
          <Typography variant="h5" sx={{ flex: 1 }}>
            {t('title')}
          </Typography>
          <Typography color="text.secondary">
            {t('summary', { total: persons.length, open: unassignedCount })}
          </Typography>
        </Stack>
        {filterOptions.length > 0 && (
          <QualificationFilter
            options={filterOptions}
            selected={filter}
            onToggle={toggleFilter}
            onReset={() => setFilter(new Set())}
          />
        )}
        {readOnly && <Alert severity="info">{t('readOnly')}</Alert>}
        {!hasAlarm ? (
          <Alert severity="info">{t('noAlarm')}</Alert>
        ) : (
          persons.length === 0 && (
            <Typography color="text.secondary">{alarms ? t('noPersons') : t('loading')}</Typography>
          )
        )}
        <Box
          sx={{
            display: 'grid',
            gap: 1,
            gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 26rem), 1fr))',
          }}
        >
          {persons.map((person) => (
            <PersonRow
              key={person.id ?? person.recipientId}
              person={person}
              vehicles={crewVehicles}
              readOnly={readOnly}
              dimmed={
                filter.size > 0 &&
                !(person.qualifications ?? []).some((q) => filter.has(q.shortForm))
              }
              onAssign={(vehicle) =>
                person.id && assignVehicle(person.id, vehicle.id!, vehicle.name)
              }
              onFunktion={(funktion) => person.id && updateFunktion(person.id, funktion)}
              onUnassign={() => person.id && assignVehicle(person.id, null, '')}
            />
          ))}
        </Box>
      </Stack>

      <Box sx={{ order: { xs: 1, md: 2 } }}>
        <VehicleColumn
          entries={entries}
          crewCount={crewCount}
          readOnly={readOnly}
          onActivate={activate}
          onDeactivate={setToDeactivate}
        />
      </Box>

      {toDeactivate && (
        <ConfirmDialog
          title={t('deactivateTitle', { name: toDeactivate.name })}
          text={t('deactivateText', { count: crewCount(toDeactivate.id) })}
          yes={t('deactivate')}
          no={t('cancel')}
          onConfirm={(confirmed) => void deactivate(confirmed)}
        />
      )}
    </Box>
  );
}
