'use client';

import AddIcon from '@mui/icons-material/Add';
import CloseIcon from '@mui/icons-material/Close';
import RemoveIcon from '@mui/icons-material/Remove';
import PersonIcon from '@mui/icons-material/Person';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import ToggleButton from '@mui/material/ToggleButton';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { dispatchVehicles, DispatchVehicle } from '../../common/crewDispatch';
import {
  confirmedCrewAssignments,
  confirmedRecipientsKey,
  isManualEntry,
  visibleCrewAssignments,
} from '../../common/crewMerge';
import { crewFunktionChipSx, DEFAULT_CREW_FUNKTION } from '../../common/crewFunktionen';
import { nimmtBesatzung } from '../../common/vehicle-utils';
import { sortVehiclesOwnFirst } from '../../common/vehicleGroups';
import useCrewAssignments from '../../hooks/useCrewAssignments';
import useCrewFunktionen from '../../hooks/useCrewFunktionen';
import useFahrtenbuchPersons from '../../hooks/useFahrtenbuchPersons';
import { useFirecall } from '../../hooks/useFirecall';
import useFirecallAlarms from '../../hooks/useFirecallAlarms';
import useFirecallItemAdd from '../../hooks/useFirecallItemAdd';
import useFirecallItemUpdate from '../../hooks/useFirecallItemUpdate';
import useFirecallWriteAccess from '../../hooks/useFirecallWriteAccess';
import useOwnFleet from '../../hooks/useOwnFleet';
import { useKostenersatzVehicles } from '../../hooks/useKostenersatzVehicles';
import useVehicles from '../../hooks/useVehicles';
import CrewFunktionChip from '../crew/CrewFunktionChip';
import CrewPersonSearch from '../crew/CrewPersonSearch';
import CrewQualificationChips from '../crew/CrewQualificationChips';
import ConfirmDialog from '../dialogs/ConfirmDialog';
import {
  CrewAssignment,
  CrewQualification,
  CrewFunktion,
  firecallAlarmIds,
  Fzg,
} from '../firebase/firestore';

/**
 * Größe einer Schaltfläche: deutlich über dem Mindestmaß von 48 px, weil am
 * Tablet in der Halle mit Handschuhen und im Stehen getippt wird.
 */
const TOUCH = { minHeight: 64, minWidth: 88, fontSize: '1.15rem', px: 2 };

/**
 * Schaltflächen in einem Raster, das mit der Karte mitgeht: so viele je
 * Zeile, wie hineinpassen, jede mindestens tippgroß.
 */
const TOUCH_GRID = {
  display: 'grid',
  gap: 1,
  gridTemplateColumns: 'repeat(auto-fill, minmax(4.5rem, 1fr))',
} as const;

/** Breite des Funktionskürzels vor dem Namen; bei FM bleibt sie leer. */
const FUNKTION_WIDTH = '3.25rem';

/**
 * Höhe der Funktionsknöpfe an der Person: niedriger als die übrigen
 * Schaltflächen, sonst nehmen sie bei vielen Personen zu viel Platz.
 */
const FUNKTION_BUTTON_HEIGHT = 48;

/** Höhe einer Zeile kleiner Qualifikations-Chips. */
const QUALIFICATION_ROW_HEIGHT = 24;

/** Grün der Zusage im BlaulichtSMS-Dashboard, wie am Monitor. */
const CONFIRMED_COLOR = '#088a08';

/** Wie oft die Zusagen aus BlaulichtSMS nachgeladen werden. */
const ALARM_REFRESH_MS = 30_000;

const DEFAULT_FUNKTION: CrewFunktion = DEFAULT_CREW_FUNKTION;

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
  // Die Funktionen als Schaltflächen in der Reihenfolge der Gruppe; FM ist
  // die Vorgabe und braucht keine.
  const funktionen = useCrewFunktionen();
  const selectable = funktionen.options(person.funktion).filter((f) => f.id !== DEFAULT_FUNKTION);

  return (
    <Paper
      elevation={0}
      data-testid="dispatch-person"
      data-dimmed={dimmed || undefined}
      sx={{
        // Wie die Rückmeldungen im BlaulichtSMS-Dashboard und am Monitor:
        // Rand links grün für die Zusage, blau, sobald eingeteilt.
        px: 1,
        py: 0.75,
        display: 'flex',
        flexDirection: 'column',
        gap: 1,
        minWidth: 0,
        borderRadius: 2,
        border: 1,
        borderColor: 'divider',
        borderLeft: '8px solid',
        // Nachgetragene Personen grau wie Handeinträge am Monitor.
        borderLeftColor: assigned
          ? 'primary.main'
          : isManualEntry(person)
            ? 'text.disabled'
            : CONFIRMED_COLOR,
        boxShadow: '0 4px 12px rgba(0, 0, 0, 0.08)',
        transition: 'opacity 150ms, filter 150ms',
        ...(dimmed && { opacity: 0.35, filter: 'grayscale(1)' }),
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
        <Box sx={{ width: FUNKTION_WIDTH, flex: '0 0 auto' }}>
          {person.funktion && person.funktion !== DEFAULT_FUNKTION && (
            <CrewFunktionChip funktion={person.funktion} sx={{ width: '100%' }} />
          )}
        </Box>
        {/* Umbrechen statt abschneiden: ein Name muss lesbar bleiben. */}
        {/* Der Name ist das, was man in der Halle sucht: größer als alles
            andere auf der Karte. */}
        <Typography
          component="div"
          data-testid="person-name"
          sx={{ fontSize: '1.6rem', fontWeight: 500, lineHeight: 1.2, minWidth: 0 }}
        >
          {person.name}
        </Typography>
      </Box>
      {/* Die Zeile bleibt auch ohne Qualifikation stehen: Sonst lägen die
          Schaltflächen je Karte unterschiedlich hoch. */}
      <Box
        data-testid="qualification-row"
        sx={{ minHeight: QUALIFICATION_ROW_HEIGHT, pl: `calc(${FUNKTION_WIDTH} + 8px)` }}
      >
        <CrewQualificationChips qualifications={person.qualifications} />
      </Box>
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
            deleteIcon={<CloseIcon aria-label={t('unassign')} titleAccess={t('unassign')} />}
            sx={{
              // So breit wie der Name, nicht wie die Karte; die Schrift sitzt
              // am Label, die Schriftgröße des Chips selbst erreicht es nicht.
              alignSelf: 'flex-start',
              maxWidth: '100%',
              height: 52,
              borderRadius: 2,
              '& .MuiChip-label': { fontSize: '1.15rem', fontWeight: 700, px: 2 },
              '& .MuiChip-deleteIcon': { fontSize: 28, mr: 1 },
            }}
          />
          {/* Die Funktionen als Raster, das mit der Karte mitgeht: in einer
              Zeile wären sie breiter als die Karte. Ein zweiter Tipp auf die
              gewählte Funktion setzt auf FM zurück. */}
          <Box role="group" aria-label={t('funktion')} sx={TOUCH_GRID}>
            {selectable.map((funktion) => {
              const selected = person.funktion === funktion.id;
              return (
                <Tooltip key={funktion.id} title={funktion.name}>
                  <span>
                    <ToggleButton
                      value={funktion.id}
                      selected={selected}
                      disabled={readOnly}
                      onChange={() => onFunktion(selected ? DEFAULT_FUNKTION : funktion.id)}
                      aria-label={funktion.name}
                      sx={{
                        width: '100%',
                        height: FUNKTION_BUTTON_HEIGHT,
                        fontSize: '1.05rem',
                        px: 0.5,
                        py: 0,
                        '&.Mui-selected, &.Mui-selected:hover': {
                          fontWeight: 700,
                          ...crewFunktionChipSx(funktion),
                        },
                      }}
                    >
                      {funktion.shortForm}
                    </ToggleButton>
                  </span>
                </Tooltip>
              );
            })}
          </Box>
        </>
      ) : vehicles.length === 0 ? (
        <Typography color="text.secondary">{t('activateFirst')}</Typography>
      ) : (
        <Box sx={{ ...TOUCH_GRID, gridTemplateColumns: 'repeat(auto-fill, minmax(6.5rem, 1fr))' }}>
          {vehicles.map((vehicle) => (
            <Button
              key={vehicle.id}
              variant="outlined"
              disabled={readOnly}
              onClick={() => onAssign(vehicle)}
              sx={{ minHeight: TOUCH.minHeight, fontSize: TOUCH.fontSize, px: 1, lineHeight: 1.2 }}
            >
              {vehicle.name}
            </Button>
          ))}
        </Box>
      )}
    </Paper>
  );
}

/** Größe der Personenkarten je Gerät, als CSS-`zoom`. */
const SCALE_STORAGE_KEY = 'crewDispatch.personScale';
const SCALE_MIN = 0.7;
const SCALE_MAX = 1.6;
const SCALE_STEP = 0.1;

function readScale(): number {
  try {
    const value = Number(localStorage.getItem(SCALE_STORAGE_KEY));
    return Number.isFinite(value) && value >= SCALE_MIN && value <= SCALE_MAX ? value : 1;
  } catch {
    return 1;
  }
}

/**
 * Faktor für die Größe der Personenkarten, im localStorage des Geräts: Jedes
 * Tablet hat eine andere Größe, eingestellt wird einmal am Gerät.
 */
function usePersonScale() {
  const [scale, setScaleState] = useState(readScale);
  const setScale = useCallback((next: number) => {
    const clamped = Math.round(Math.min(SCALE_MAX, Math.max(SCALE_MIN, next)) * 10) / 10;
    setScaleState(clamped);
    try {
      localStorage.setItem(SCALE_STORAGE_KEY, String(clamped));
    } catch {
      // Ohne Speicher gilt die Größe nur bis zum Neuladen.
    }
  }, []);
  return [scale, setScale] as const;
}

function ScaleControl({ scale, onChange }: { scale: number; onChange: (scale: number) => void }) {
  const t = useTranslations('crewDispatch');
  return (
    <Stack direction="row" sx={{ alignItems: 'center' }}>
      <Tooltip title={t('scaleDown')}>
        <span>
          <IconButton
            aria-label={t('scaleDown')}
            disabled={scale <= SCALE_MIN}
            onClick={() => onChange(scale - SCALE_STEP)}
            sx={{ width: 48, height: 48 }}
          >
            <RemoveIcon />
          </IconButton>
        </span>
      </Tooltip>
      <Tooltip title={t('scaleReset')}>
        <Button
          aria-label={t('scaleReset')}
          onClick={() => onChange(1)}
          sx={{ minWidth: 64, minHeight: 48 }}
        >
          {`${Math.round(scale * 100)} %`}
        </Button>
      </Tooltip>
      <Tooltip title={t('scaleUp')}>
        <span>
          <IconButton
            aria-label={t('scaleUp')}
            disabled={scale >= SCALE_MAX}
            onClick={() => onChange(scale + SCALE_STEP)}
            sx={{ width: 48, height: 48 }}
          >
            <AddIcon />
          </IconButton>
        </span>
      </Tooltip>
    </Stack>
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
  crewOf,
  readOnly,
  onActivate,
  onDeactivate,
}: {
  entries: DispatchVehicle<Fzg>[];
  crewOf: (vehicleId?: string) => CrewAssignment[];
  readOnly: boolean;
  onActivate: (name: string) => void;
  onDeactivate: (vehicle: Fzg) => void;
}) {
  const t = useTranslations('crewDispatch');
  return (
    <Stack spacing={1} sx={{ minWidth: 0 }}>
      <Typography variant="h6" sx={{ fontWeight: 400 }}>
        {t('vehicles')}
      </Typography>
      <Typography
        variant="body2"
        color="text.secondary"
        sx={{ display: { xs: 'none', md: 'block' } }}
      >
        {t('vehiclesHint')}
      </Typography>
      <Box
        sx={{
          display: 'grid',
          gap: 1,
          gridTemplateColumns: {
            xs: 'repeat(auto-fill, minmax(9rem, 1fr))',
            md: '1fr',
          },
        }}
      >
        {entries.map((entry, index) => (
          <Button
            key={entry.vehicle?.id ?? `${entry.name}-${index}`}
            variant={entry.active ? 'contained' : 'outlined'}
            disabled={readOnly}
            aria-label={entry.name}
            onClick={() =>
              entry.active && entry.vehicle ? onDeactivate(entry.vehicle) : onActivate(entry.name)
            }
            sx={{
              minHeight: TOUCH.minHeight,
              minWidth: 0,
              px: 1.5,
              py: 0.75,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              justifyContent: 'center',
              textAlign: 'left',
              borderRadius: 2,
            }}
          >
            <Box
              component="span"
              sx={{ fontSize: TOUCH.fontSize, lineHeight: 1.2, overflowWrap: 'anywhere' }}
            >
              {entry.name}
            </Box>
            {entry.active && entry.vehicle && (
              <VehicleCrewSummary vehicleId={entry.vehicle.id!} crew={crewOf(entry.vehicle.id)} />
            )}
          </Button>
        ))}
      </Box>
    </Stack>
  );
}

/** Funktionen, deren Besetzung am Fahrzeug klein angezeigt wird. */
const SUMMARY_FUNKTIONEN = ['Gruppenkommandant', 'Maschinist', 'Atemschutzträger'];

/**
 * Unter dem Fahrzeugnamen: Zahl der eingeteilten Personen und klein, ob GK,
 * MA und ATS besetzt sind — besetzt in ihren Farben, fehlend blass.
 */
function VehicleCrewSummary({ vehicleId, crew }: { vehicleId: string; crew: CrewAssignment[] }) {
  const funktionen = useCrewFunktionen();
  return (
    <Box
      component="span"
      data-testid={`vehicle-summary-${vehicleId}`}
      aria-hidden
      sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.5, flexWrap: 'wrap' }}
    >
      <PersonIcon sx={{ fontSize: '1rem' }} />
      <Box component="span" data-testid="vehicle-crew-count" sx={{ fontWeight: 700, mr: 0.5 }}>
        {crew.length}
      </Box>
      {SUMMARY_FUNKTIONEN.map((id) => {
        const def = funktionen.get(id);
        const count = crew.filter((c) => c.funktion === id).length;
        const present = count > 0;
        return (
          <Box
            key={id}
            component="span"
            data-present={present}
            sx={{
              px: 0.5,
              borderRadius: 0.5,
              fontSize: '0.7rem',
              lineHeight: 1.6,
              fontWeight: 700,
              ...(present
                ? { bgcolor: 'background.paper', color: 'text.primary', ...crewFunktionChipSx(def) }
                : { border: '1px dashed currentColor', opacity: 0.45 }),
            }}
          >
            {count > 1 ? `${count}× ${def.shortForm}` : def.shortForm}
          </Box>
        );
      })}
    </Box>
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
  const {
    crewAssignments,
    syncFromAlarms,
    assignVehicle,
    updateFunktion,
    addManualPerson,
    addPersonFromRecipient,
  } = useCrewAssignments();
  const hasAlarm = hasFirecall && firecallAlarmIds(firecall).length > 0;
  const alarms = useFirecallAlarms(hasFirecall ? firecall : undefined, {
    refreshMs: ALARM_REFRESH_MS,
  });
  const { vehicles } = useVehicles();
  const { vehicles: catalogue } = useKostenersatzVehicles();
  const addFirecallItem = useFirecallItemAdd();
  const updateFirecallItem = useFirecallItemUpdate();
  const [toDeactivate, setToDeactivate] = useState<Fzg | undefined>();
  const [personScale, setPersonScale] = usePersonScale();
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

  // Zusagen aus BlaulichtSMS und wer hier oder im Besatzungs-Board von Hand
  // nachgetragen wurde; Absagen und zurückgezogene Zusagen nicht.
  // Alphabetisch statt nach Zuordnung: Auf dem Tablet springt sonst die Zeile
  // weg, die man gerade antippt.
  const persons = useMemo(() => {
    const confirmed = confirmedCrewAssignments(crewAssignments, alarms);
    const added = visibleCrewAssignments(crewAssignments, alarms).filter(
      (a) => isManualEntry(a) && !confirmed.includes(a),
    );
    return [...confirmed, ...added].sort((a, b) => a.name.localeCompare(b.name, 'de'));
  }, [crewAssignments, alarms]);
  const { activePersons } = useFahrtenbuchPersons(hasFirecall ? firecall.group : undefined);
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
  const crewOf = useCallback(
    (vehicleId?: string) =>
      vehicleId ? crewAssignments.filter((a) => a.vehicleId === vehicleId) : [],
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
        <Stack
          direction="row"
          sx={{ alignItems: 'center', flexWrap: 'wrap', columnGap: 2, rowGap: 1 }}
        >
          <Typography variant="h5" sx={{ flex: 1 }}>
            {t('title')}
          </Typography>
          <Typography color="text.secondary">
            {t('summary', { total: persons.length, open: unassignedCount })}
          </Typography>
          {/* Dieselbe Suche wie im Besatzungs-Board: wer abgesagt hat oder
              nicht alarmiert wurde und trotzdem kommt. */}
          {canWrite && (
            <CrewPersonSearch
              alarms={alarms}
              crewAssignments={crewAssignments}
              activePersons={activePersons}
              onAddManual={addManualPerson}
              onAddRecipient={addPersonFromRecipient}
              label={t('addPerson')}
              sx={{ minWidth: 260, flex: { xs: '1 1 100%', sm: '0 1 20rem' } }}
            />
          )}
        </Stack>
        {/* Filter links, rechts darunter unter der Suche die Größe der
            Personenkarten — in einer Zeile, damit der Kopf nicht wächst. */}
        <Stack
          direction="row"
          sx={{ alignItems: 'center', flexWrap: 'wrap', columnGap: 2, rowGap: 1 }}
        >
          <Box sx={{ flex: 1, minWidth: 0 }}>
            {filterOptions.length > 0 && (
              <QualificationFilter
                options={filterOptions}
                selected={filter}
                onToggle={toggleFilter}
                onReset={() => setFilter(new Set())}
              />
            )}
          </Box>
          <ScaleControl scale={personScale} onChange={setPersonScale} />
        </Stack>
        {readOnly && <Alert severity="info">{t('readOnly')}</Alert>}
        {!hasAlarm ? (
          <Alert severity="info">{t('noAlarm')}</Alert>
        ) : (
          persons.length === 0 && (
            <Typography color="text.secondary">{alarms ? t('noPersons') : t('loading')}</Typography>
          )
        )}
        {/* Der Faktor wirkt nur hier, nicht auf Kopf und Fahrzeuge. `zoom`
            statt Schriftgröße: Auch die Mindestbreite der Karten wächst mit,
            also stehen bei größerer Darstellung weniger Spalten nebeneinander
            statt über den Rand. */}
        <Box
          data-testid="dispatch-persons"
          style={{ zoom: personScale }}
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
          crewOf={crewOf}
          readOnly={readOnly}
          onActivate={activate}
          onDeactivate={setToDeactivate}
        />
      </Box>

      {toDeactivate && (
        <ConfirmDialog
          title={t('deactivateTitle', { name: toDeactivate.name })}
          text={t('deactivateText', { count: crewOf(toDeactivate.id).length })}
          yes={t('deactivate')}
          no={t('cancel')}
          onConfirm={(confirmed) => void deactivate(confirmed)}
        />
      )}
    </Box>
  );
}
