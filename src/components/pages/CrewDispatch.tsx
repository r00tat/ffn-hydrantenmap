'use client';

import CloseIcon from '@mui/icons-material/Close';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Badge from '@mui/material/Badge';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { dispatchVehicles, DispatchVehicle } from '../../common/crewDispatch';
import { visibleCrewAssignments } from '../../common/crewMerge';
import { normalizePersonName } from '../../common/fahrtenbuch';
import { nimmtBesatzung } from '../../common/vehicle-utils';
import useCrewAssignments from '../../hooks/useCrewAssignments';
import useFahrtenbuchPersons from '../../hooks/useFahrtenbuchPersons';
import { useFirecall } from '../../hooks/useFirecall';
import useFirecallAlarms from '../../hooks/useFirecallAlarms';
import useFirecallItemAdd from '../../hooks/useFirecallItemAdd';
import useFirecallItemUpdate from '../../hooks/useFirecallItemUpdate';
import useFirecallWriteAccess from '../../hooks/useFirecallWriteAccess';
import { useKostenersatzVehicles } from '../../hooks/useKostenersatzVehicles';
import useVehicles from '../../hooks/useVehicles';
import ConfirmDialog from '../dialogs/ConfirmDialog';
import {
  CrewAssignment,
  CREW_FUNKTIONEN,
  CrewFunktion,
  funktionAbkuerzung,
  Fzg,
} from '../firebase/firestore';

/** Mindestgröße einer Schaltfläche, damit sie auf dem Tablet sicher trifft. */
const TOUCH = { minHeight: 48, minWidth: 64, fontSize: '1rem' };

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
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 1,
        borderColor: assigned ? 'primary.main' : undefined,
      }}
    >
      <Typography variant="h6" sx={{ minWidth: '12rem', flex: '0 0 auto' }}>
        {person.name}
      </Typography>
      {assigned ? (
        <>
          <Chip color="primary" label={assigned.name} sx={{ ...TOUCH, fontWeight: 700 }} />
          <ToggleButtonGroup
            exclusive
            value={person.funktion}
            onChange={(_, funktion) => funktion && onFunktion(funktion)}
            disabled={readOnly}
            aria-label={t('funktion')}
          >
            {CREW_FUNKTIONEN.map((funktion) => (
              <Tooltip key={funktion} title={funktion}>
                <ToggleButton value={funktion} sx={TOUCH}>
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
                sx={{ width: 48, height: 48 }}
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
    </Paper>
  );
}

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
      <Typography variant="body2" color="text.secondary">
        {t('vehiclesHint')}
      </Typography>
      {entries.map((entry, index) => (
        <Badge
          key={entry.vehicle?.id ?? `${entry.name}-${index}`}
          color="secondary"
          badgeContent={entry.active ? crewCount(entry.vehicle?.id) : 0}
          sx={{ display: 'block' }}
        >
          <Button
            fullWidth
            variant={entry.active ? 'contained' : 'outlined'}
            disabled={readOnly}
            onClick={() =>
              entry.active && entry.vehicle
                ? onDeactivate(entry.vehicle)
                : onActivate(entry.name)
            }
            sx={{ ...TOUCH, justifyContent: 'flex-start' }}
          >
            {entry.name}
          </Button>
        </Badge>
      ))}
    </Stack>
  );
}

/**
 * Fahrzeugeinteilung für das Tablet in der Halle (docs/monitor-einbindung.md,
 * Abschnitt „Einteilung am Tablet"). Rechts die Fahrzeuge zum Aktivieren,
 * links die Mannschaft mit einer Schaltfläche je aktivem Fahrzeug. Nach der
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
  const {
    crewAssignments,
    syncFromAlarms,
    addManualPerson,
    assignVehicle,
    updateFunktion,
  } = useCrewAssignments();
  const alarms = useFirecallAlarms(hasFirecall ? firecall : undefined);
  const { vehicles } = useVehicles();
  const { vehicles: catalogue } = useKostenersatzVehicles();
  const { activePersons } = useFahrtenbuchPersons(firecall.group);
  const addFirecallItem = useFirecallItemAdd();
  const updateFirecallItem = useFirecallItemUpdate();
  const [toDeactivate, setToDeactivate] = useState<Fzg | undefined>();
  const [newPerson, setNewPerson] = useState('');

  // Zusagen aus BlaulichtSMS einmal je Alarm-Satz übernehmen, wie im
  // Besatzungs-Board der Einsatzübersicht.
  const alarmKey = (alarms ?? []).map((a) => a.alarmId).sort().join(',');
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
      [...visibleCrewAssignments(crewAssignments, alarms)].sort((a, b) =>
        a.name.localeCompare(b.name, 'de'),
      ),
    [crewAssignments, alarms],
  );
  const crewVehicles = useMemo(
    () => vehicles.filter((v) => v.id && nimmtBesatzung(v)),
    [vehicles],
  );
  const entries = useMemo(
    () => dispatchVehicles(catalogue, vehicles),
    [catalogue, vehicles],
  );
  const crewCount = useCallback(
    (vehicleId?: string) =>
      vehicleId ? crewAssignments.filter((a) => a.vehicleId === vehicleId).length : 0,
    [crewAssignments],
  );
  const personOptions = useMemo(() => {
    const taken = new Set(crewAssignments.map((a) => normalizePersonName(a.name)));
    return activePersons
      .map((p) => p.name)
      .filter((name) => !taken.has(normalizePersonName(name)));
  }, [activePersons, crewAssignments]);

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

  const addPerson = (name: string | null) => {
    const value = name?.trim();
    if (!value) return;
    addManualPerson(value);
    setNewPerson('');
  };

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
        gridTemplateColumns: { xs: '1fr', md: '1fr 18rem' },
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
        {persons.length === 0 && (
          <Typography color="text.secondary">{t('noPersons')}</Typography>
        )}
        {persons.map((person) => (
          <PersonRow
            key={person.id ?? person.recipientId}
            person={person}
            vehicles={crewVehicles}
            readOnly={readOnly}
            onAssign={(vehicle) =>
              person.id && assignVehicle(person.id, vehicle.id!, vehicle.name)
            }
            onFunktion={(funktion) =>
              person.id && updateFunktion(person.id, funktion)
            }
            onUnassign={() => person.id && assignVehicle(person.id, null, '')}
          />
        ))}
        {!readOnly && (
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', pt: 1 }}>
            <Autocomplete
              freeSolo
              options={personOptions}
              inputValue={newPerson}
              onInputChange={(_, value) => setNewPerson(value)}
              onChange={(_, value) => addPerson(value)}
              sx={{ flex: 1 }}
              renderInput={(params) => (
                <TextField {...params} label={t('addPerson')} />
              )}
            />
            <Button
              variant="outlined"
              startIcon={<PersonAddIcon />}
              onClick={() => addPerson(newPerson)}
              disabled={!newPerson.trim()}
              sx={TOUCH}
            >
              {t('add')}
            </Button>
          </Stack>
        )}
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

