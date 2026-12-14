'use client';

import CloseIcon from '@mui/icons-material/Close';
import Alert from '@mui/material/Alert';
import Badge from '@mui/material/Badge';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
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
  onAssign,
  onFunktion,
  onUnassign,
}: {
  person: CrewAssignment;
  vehicles: Fzg[];
  readOnly: boolean;
  onAssign: (vehicle: Fzg) => void;
  onFunktion: (funktion: CrewFunktion) => void;
  onUnassign: () => void;
}) {
  const t = useTranslations('crewDispatch');
  const assigned = vehicles.find((v) => v.id === person.vehicleId);

  return (
    <Paper
      variant="outlined"
      sx={{
        p: 1,
        display: 'flex',
        flexDirection: 'column',
        gap: 1,
        borderColor: assigned ? 'primary.main' : undefined,
        borderWidth: assigned ? 2 : 1,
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
            <Chip color="primary" label={assigned.name} sx={{ ...TOUCH, fontWeight: 700 }} />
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
            {!readOnly && (
              <Tooltip title={t('unassign')}>
                <IconButton
                  color="error"
                  onClick={onUnassign}
                  aria-label={t('unassign')}
                  sx={{ width: 64, height: 64, ml: 'auto' }}
                >
                  <CloseIcon />
                </IconButton>
              </Tooltip>
            )}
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
