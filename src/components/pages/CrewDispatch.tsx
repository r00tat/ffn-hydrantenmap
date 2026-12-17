'use client';

import AddIcon from '@mui/icons-material/Add';
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import LocalShippingIcon from '@mui/icons-material/LocalShipping';
import CloseIcon from '@mui/icons-material/Close';
import RemoveIcon from '@mui/icons-material/Remove';
import PersonIcon from '@mui/icons-material/Person';
import PlaylistRemoveIcon from '@mui/icons-material/PlaylistRemove';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { crewByVehicle } from '../../common/crewByVehicle';
import { dispatchVehicles, DispatchVehicle } from '../../common/crewDispatch';
import {
  confirmedCrewAssignments,
  confirmedRecipientsKey,
  collectHiddenRecipients,
  isHiddenCrewEntry,
  isManualEntry,
  visibleCrewAssignments,
} from '../../common/crewMerge';
import { crewFunktionChipSx, DEFAULT_CREW_FUNKTION } from '../../common/crewFunktionen';
import { countQualifications, type QualificationCount } from '../../common/crewQualificationCounts';
import { pickPrimaryAlarm } from '../../common/alarmMatch';
import {
  dispatchContext,
  selectDispatchOrder,
  sortByDispatchOrder,
} from '../../common/crewProposal/dispatchOrder';
import { withDispatchOrder, type EinteilungRules } from '../../common/crewProposal/einteilungRules';
import {
  buildProposalInput,
  overfilledVehicles,
  vehicleSeats,
} from '../../common/crewProposal/proposalInput';
import { proposeCrew, type OpenSlot } from '../../common/crewProposal/proposeCrew';
import { catalogueKategorie, nimmtBesatzung } from '../../common/vehicle-utils';
import { sortVehiclesOwnFirst } from '../../common/vehicleGroups';
import useCrewAssignments from '../../hooks/useCrewAssignments';
import useCrewFunktionen from '../../hooks/useCrewFunktionen';
import useEinteilungRules from '../../hooks/useEinteilungRules';
import useFahrtenbuchGroupStandort from '../../hooks/useFahrtenbuchGroupStandort';
import useFahrtenbuchPersons from '../../hooks/useFahrtenbuchPersons';
import { useFirecall } from '../../hooks/useFirecall';
import useFirecallAlarms from '../../hooks/useFirecallAlarms';
import useCrewQualifications from '../../hooks/useCrewQualifications';
import { fillMissingQualifications } from '../../common/crewProposal/recipientQualifications';
import useFirecallItemAdd from '../../hooks/useFirecallItemAdd';
import useFirecallItemUpdate from '../../hooks/useFirecallItemUpdate';
import useFirecallWriteAccess from '../../hooks/useFirecallWriteAccess';
import useGroupServiceArea from '../../hooks/useGroupServiceArea';
import useOwnFleet from '../../hooks/useOwnFleet';
import { useKostenersatzVehicles } from '../../hooks/useKostenersatzVehicles';
import useVehicles from '../../hooks/useVehicles';
import CrewFunktionChip from '../crew/CrewFunktionChip';
import CrewPersonSearch from '../crew/CrewPersonSearch';
import CrewQualificationChips from '../crew/CrewQualificationChips';
import { alarmRefreshMs } from '../../common/alarmRefresh';
import ConfirmDialog from '../dialogs/ConfirmDialog';
import { RulesFlow } from '../Personal/einteilung/EinteilungPreview';
import { useSnackbar } from '../providers/SnackbarProvider';
import DispatchOrderBar, { NO_DISPATCH_ORDER } from './DispatchOrderBar';
import useProposeWithDispatch from './useProposeWithDispatch';
import usePersistDispatchOrder from './usePersistDispatchOrder';
import {
  CrewAssignment,
  CrewFunktion,
  CrewQualification,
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

/**
 * Maße der Personenkarte: unter dem Breakpoint `xl` (1536 px), also am
 * Tablet, kompakt; ab `xl` wie bisher. Am Tablet sollen möglichst viele
 * Personen auf einmal zu sehen sein — schmalere Karten ergeben eine Spalte
 * mehr, niedrigere Fahrzeugknöpfe kürzere Karten. Die Knöpfe bleiben
 * mindestens 48 px hoch, der Fahrzeug-Chip 44 px. Feinjustiert wird je
 * Gerät mit − / +.
 */
const CARD = {
  minWidth: { xs: '20rem', xl: '26rem' },
  nameFontSize: { xs: '1.35rem', xl: '1.6rem' },
  gap: { xs: 0.5, xl: 1 },
  vehicleChipHeight: { xs: 44, xl: 52 },
  vehicleChipFontSize: { xs: '1.05rem', xl: '1.15rem' },
  vehicleButtonHeight: { xs: 48, xl: TOUCH.minHeight },
  vehicleButtonFontSize: { xs: '1.05rem', xl: TOUCH.fontSize },
  vehicleButtonMinWidth: { xs: '5.5rem', xl: '6.5rem' },
  // Die Kürzel sind zwei bis drei Zeichen lang: schmal genug, dass alle
  // Funktionen in einer Zeile der Karte stehen statt in zweien.
  funktionButtonMinWidth: { xs: '2.75rem', xl: '4.5rem' },
  funktionGap: { xs: 0.5, xl: 1 },
} as const;

/** Grün der Zusage im BlaulichtSMS-Dashboard, wie am Monitor. */
const CONFIRMED_COLOR = '#088a08';

/** Wie oft die Zusagen aus BlaulichtSMS nachgeladen werden. */

const DEFAULT_FUNKTION: CrewFunktion = DEFAULT_CREW_FUNKTION;

/**
 * Eine Person als kompakte Karte: Name und Qualifikationen aus BlaulichtSMS
 * oben, darunter je aktivem Fahrzeug eine Schaltfläche bzw. nach der
 * Zuordnung Fahrzeug, Funktion und ein X zum Abnehmen. Bei 25 Personen soll
 * die Mannschaft die Seite füllen, nicht die Fahrzeuge.
 */
/** Raster der Personenkarten, in beiden Ansichten gleich. */
const PERSON_GRID_SX = {
  display: 'grid',
  gap: 1,
  gridTemplateColumns: {
    xs: `repeat(auto-fill, minmax(min(100%, ${CARD.minWidth.xs}), 1fr))`,
    xl: `repeat(auto-fill, minmax(min(100%, ${CARD.minWidth.xl}), 1fr))`,
  },
} as const;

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
      data-name={person.name}
      data-dimmed={dimmed || undefined}
      sx={{
        // Wie die Rückmeldungen im BlaulichtSMS-Dashboard und am Monitor:
        // Rand links grün für die Zusage, blau, sobald eingeteilt.
        px: 1,
        py: { xs: 0.5, xl: 0.75 },
        display: 'flex',
        flexDirection: 'column',
        gap: CARD.gap,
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
          sx={{ fontSize: CARD.nameFontSize, fontWeight: 500, lineHeight: 1.2, minWidth: 0 }}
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
              height: CARD.vehicleChipHeight,
              borderRadius: 2,
              '& .MuiChip-label': { fontSize: CARD.vehicleChipFontSize, fontWeight: 700, px: 2 },
              '& .MuiChip-deleteIcon': { fontSize: 28, mr: 1 },
            }}
          />
          {/* Die Funktionen als Raster, das mit der Karte mitgeht: in einer
              Zeile wären sie breiter als die Karte. Ein zweiter Tipp auf die
              gewählte Funktion setzt auf FM zurück. */}
          <Box
            role="group"
            aria-label={t('funktion')}
            sx={{
              ...TOUCH_GRID,
              gap: CARD.funktionGap,
              gridTemplateColumns: {
                // auto-fit statt auto-fill: keine leeren Spalten, die
                // Funktionen teilen sich die ganze Breite der Karte.
                xs: `repeat(auto-fit, minmax(${CARD.funktionButtonMinWidth.xs}, 1fr))`,
                xl: `repeat(auto-fill, minmax(${CARD.funktionButtonMinWidth.xl}, 1fr))`,
              },
            }}
          >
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
      ) : vehicles.length === 0 ? null : (
        <Box
          sx={{
            ...TOUCH_GRID,
            gridTemplateColumns: {
              xs: `repeat(auto-fill, minmax(${CARD.vehicleButtonMinWidth.xs}, 1fr))`,
              xl: `repeat(auto-fill, minmax(${CARD.vehicleButtonMinWidth.xl}, 1fr))`,
            },
          }}
        >
          {vehicles.map((vehicle) => (
            <Button
              key={vehicle.id}
              variant="outlined"
              disabled={readOnly}
              onClick={() => onAssign(vehicle)}
              sx={{
                minHeight: CARD.vehicleButtonHeight,
                fontSize: CARD.vehicleButtonFontSize,
                px: 1,
                py: 0.5,
                lineHeight: 1.2,
              }}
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

/**
 * Der Ablauf der Einteilungsregeln wie in der Verwaltung, zum Nachsehen am
 * Tablet: warum der Vorschlag jemanden wohin setzt. Die Farben der Kürzel
 * kommen aus den Qualifikationen der Mannschaft — den Katalog der Gruppe
 * lädt die Einteilung nicht.
 */
function RulesFlowDialog({
  rules,
  persons,
  onClose,
}: {
  rules: EinteilungRules;
  persons: readonly CrewAssignment[];
  onClose: () => void;
}) {
  const t = useTranslations('crewDispatch');
  const tr = useTranslations('einteilungRules');
  const { all } = useCrewFunktionen();
  const catalog = useMemo(() => {
    const byShortForm = new Map<string, CrewQualification>();
    for (const q of persons.flatMap((p) => p.qualifications ?? [])) {
      if (!byShortForm.has(q.shortForm)) byShortForm.set(q.shortForm, q);
    }
    return [...byShortForm.values()];
  }, [persons]);
  return (
    <Dialog open onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>{tr('flowTitle')}</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {tr('flowIntro')}
        </Typography>
        <RulesFlow rules={rules} funktionen={all} catalog={catalog} />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('close')}</Button>
      </DialogActions>
    </Dialog>
  );
}

/** Ansicht der Personen je Gerät: nach Namen oder nach Fahrzeug. */
type PersonView = 'persons' | 'vehicles';
const VIEW_STORAGE_KEY = 'crewDispatch.view';

function readView(): PersonView {
  try {
    return localStorage.getItem(VIEW_STORAGE_KEY) === 'vehicles' ? 'vehicles' : 'persons';
  } catch {
    return 'persons';
  }
}

/**
 * Wie die Kartengröße im localStorage des Geräts: Das Tablet in der Halle
 * bleibt bei der Ansicht, die dort gewählt wurde.
 */
function usePersonView() {
  const [view, setViewState] = useState(readView);
  const setView = useCallback((next: PersonView) => {
    setViewState(next);
    try {
      localStorage.setItem(VIEW_STORAGE_KEY, next);
    } catch {
      // Ohne Speicher gilt die Ansicht nur bis zum Neuladen.
    }
  }, []);
  return [view, setView] as const;
}

function ViewControl({
  view,
  onChange,
}: {
  view: PersonView;
  onChange: (view: PersonView) => void;
}) {
  const t = useTranslations('crewDispatch');
  return (
    <ToggleButtonGroup
      exclusive
      size="small"
      value={view}
      aria-label={t('view')}
      onChange={(_, next: PersonView | null) => next && onChange(next)}
    >
      <ToggleButton value="persons" sx={{ minHeight: 48, px: 2 }}>
        {t('viewPersons')}
      </ToggleButton>
      <ToggleButton value="vehicles" sx={{ minHeight: 48, px: 2 }}>
        {t('viewVehicles')}
      </ToggleButton>
    </ToggleButtonGroup>
  );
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
 * Filter nach Qualifikation (ATS, RLF, TLF …). Er blendet nur ab, statt
 * auszublenden oder umzusortieren: Die Karten bleiben, wo man sie kennt.
 * Jeder Chip nennt zugleich, wie viele der Mannschaft die Qualifikation
 * haben — die Funktionsübersicht wie im BlaulichtSMS-Dashboard.
 */
function QualificationFilter({
  options,
  total,
  selected,
  onToggle,
  onReset,
}: {
  options: QualificationCount[];
  /** Alle Zusagen, unabhängig von der Qualifikation. */
  total: number;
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
        label={
          <>
            {t('filterAll')}{' '}
            <Box component="span" sx={{ fontWeight: 700 }}>
              {total}
            </Box>
          </>
        }
        onClick={onReset}
        aria-pressed={selected.size === 0}
        variant={selected.size === 0 ? 'filled' : 'outlined'}
        sx={{ height: 48, minWidth: 64, fontSize: '1.05rem' }}
      />
      {options.map(({ qualification: q, count }) => {
        const active = selected.has(q.shortForm);
        return (
          <Chip
            key={q.shortForm}
            label={
              <>
                {q.shortForm}{' '}
                <Box component="span" sx={{ fontWeight: 700 }}>
                  {count}
                </Box>
              </>
            }
            title={`${q.name}: ${count}`}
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
  replacedBy,
  missing,
  onActivateMissing,
  seatsOf,
}: {
  entries: DispatchVehicle<Fzg>[];
  crewOf: (vehicleId?: string) => CrewAssignment[];
  readOnly: boolean;
  onActivate: (name: string) => void;
  onDeactivate: (vehicle: Fzg) => void;
  replacedBy: ReadonlyMap<string, readonly string[]>;
  /** Fahrzeuge der gewählten Ausrückeordnung, die im Einsatz noch fehlen. */
  missing: readonly string[];
  onActivateMissing: () => void;
  /** Sitzplätze des Fahrzeugs, sofern bekannt (`vehicleSeats`). */
  seatsOf: (vehicle: Fzg) => number | undefined;
}) {
  const t = useTranslations('crewDispatch');
  return (
    <Stack spacing={1} sx={{ minWidth: 0 }}>
      <Typography variant="h6" sx={{ fontWeight: 400 }}>
        {t('vehicles')}
      </Typography>
      {/* Nur auf Druck: Beim Öffnen der Seite rückt nichts von selbst aus. */}
      {!readOnly && missing.length > 0 && (
        <Tooltip title={missing.join(', ')} describeChild>
          <Button
            variant="outlined"
            startIcon={<LocalShippingIcon />}
            onClick={onActivateMissing}
            sx={{ minHeight: TOUCH.minHeight }}
          >
            {t('dispatchActivate')}
          </Button>
        </Tooltip>
      )}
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
        {entries.map((entry, index) => {
          const crew = entry.vehicle ? crewOf(entry.vehicle.id) : [];
          const seats = entry.active && entry.vehicle ? seatsOf(entry.vehicle) : undefined;
          // Nur ein Hinweis: Überfüllt wird orange, gesperrt wird nichts.
          const overfilled = seats !== undefined && crew.length > seats;
          return (
            <Button
              key={entry.vehicle?.id ?? `${entry.name}-${index}`}
              variant={entry.active ? 'contained' : 'outlined'}
              color={overfilled ? 'warning' : 'primary'}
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
                <VehicleCrewSummary
                  testId={`vehicle-summary-${entry.vehicle.id}`}
                  // Die Schaltfläche heißt für Screenreader nur wie das Fahrzeug.
                  hidden
                  crew={crew}
                  seats={seats}
                  replacedBy={replacedBy}
                />
              )}
            </Button>
          );
        })}
      </Box>
    </Stack>
  );
}

/** Funktionen, deren Besetzung am Fahrzeug klein angezeigt wird. */
const SUMMARY_FUNKTIONEN = ['Gruppenkommandant', 'Maschinist', 'Atemschutzträger'];
/** Zusätzlich angezeigt, aber nur wenn besetzt — fehlend wäre sie Lärm. */
const SUMMARY_IF_PRESENT = ['Einsatzleiter'];

/**
 * Welche Funktionen am Fahrzeug klein erscheinen und wie oft sie besetzt sind.
 * Ersetzt laut Regel eine Funktion eine andere (EL statt GK, `replaces`) und
 * ist sie am Fahrzeug, fehlt die ersetzte nicht, sondern entfällt.
 */
export function vehicleSummaryEntries(
  crew: Pick<CrewAssignment, 'funktion'>[],
  replacedBy: ReadonlyMap<string, readonly string[]>,
): { id: string; count: number }[] {
  const count = (id: string) => crew.filter((c) => c.funktion === id).length;
  const extra = [...new Set([...SUMMARY_IF_PRESENT, ...[...replacedBy.values()].flat()])].filter(
    (id) => !SUMMARY_FUNKTIONEN.includes(id) && count(id) > 0,
  );
  const base = SUMMARY_FUNKTIONEN.filter(
    (id) => count(id) > 0 || !(replacedBy.get(id) ?? []).some((sub) => count(sub) > 0),
  );
  return [...extra, ...base].map((id) => ({ id, count: count(id) }));
}

/**
 * Unter dem Fahrzeugnamen: Zahl der eingeteilten Personen und klein, ob GK,
 * MA und ATS besetzt sind — besetzt in ihren Farben, fehlend blass. Ein EL
 * steht dabei, wenn er am Fahrzeug ist, und ersetzt laut Regel den GK.
 *
 * Dieselbe Anzeige steht groß (`large`) in der Überschrift der
 * Fahrzeugansicht; ohne `replacedBy` (Gruppe „ohne Fahrzeug") nur die Zahl.
 */
function VehicleCrewSummary({
  testId,
  crew,
  seats,
  replacedBy,
  hidden,
  large = false,
}: {
  testId?: string;
  crew: CrewAssignment[];
  seats?: number;
  replacedBy?: ReadonlyMap<string, readonly string[]>;
  hidden?: boolean;
  large?: boolean;
}) {
  const funktionen = useCrewFunktionen();
  const overfilled = seats !== undefined && crew.length > seats;
  return (
    <Box
      component="span"
      data-testid={testId}
      data-overfilled={overfilled}
      aria-hidden={hidden}
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 0.5,
        mt: large ? 0 : 0.5,
        flexWrap: 'wrap',
      }}
    >
      {overfilled ? (
        <WarningAmberIcon sx={{ fontSize: large ? '1em' : '1rem' }} />
      ) : (
        <PersonIcon sx={{ fontSize: large ? '1em' : '1rem' }} />
      )}
      <Box component="span" sx={{ fontWeight: 700, mr: 0.5 }}>
        <span data-testid="vehicle-crew-count">{crew.length}</span>
        {seats !== undefined && <span data-testid="vehicle-seats">/{seats}</span>}
      </Box>
      {(replacedBy ? vehicleSummaryEntries(crew, replacedBy) : []).map(({ id, count }) => {
        const def = funktionen.get(id);
        const present = count > 0;
        return (
          <Box
            key={id}
            component="span"
            data-present={present}
            sx={{
              px: large ? 0.75 : 0.5,
              borderRadius: 0.5,
              fontSize: large ? '1rem' : '0.7rem',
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
    updateAssignment,
    updateAssignments,
    addManualPerson,
    addPersonFromRecipient,
  } = useCrewAssignments();
  const { rules, loaded: rulesLoaded } = useEinteilungRules(
    hasFirecall ? firecall.group : undefined,
  );
  // Ausgeblendete BlaulichtSMS-Empfänger (Tablets), auch ohne geladenen Alarm.
  const hiddenNames = rules?.hiddenRecipients;
  // Ersetzte Funktionen laut Regel (EL statt GK) für die Anzeige am Fahrzeug.
  const replacedBy = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const stage of rules?.stages ?? []) {
      for (const id of stage.replaces ?? []) map.set(id, [...(map.get(id) ?? []), stage.funktion]);
    }
    return map;
  }, [rules]);
  const funktionen = useCrewFunktionen();
  const showSnackbar = useSnackbar();
  const [openSlots, setOpenSlots] = useState<OpenSlot[]>([]);
  const hasAlarm = hasFirecall && firecallAlarmIds(firecall).length > 0;
  // Kurz nach dem Alarm öfter, danach seltener (`alarmRefreshMs`).
  const alarmTime = firecall.date;
  const refreshMs = useCallback((now: number) => alarmRefreshMs(alarmTime, now), [alarmTime]);
  const alarms = useFirecallAlarms(hasFirecall ? firecall : undefined, { refreshMs });
  const { vehicles } = useVehicles();
  const { vehicles: catalogue } = useKostenersatzVehicles();
  const addFirecallItem = useFirecallItemAdd();
  const updateFirecallItem = useFirecallItemUpdate();
  const [toDeactivate, setToDeactivate] = useState<Fzg | undefined>();
  const [confirmClear, setConfirmClear] = useState(false);
  const [personScale, setPersonScale] = usePersonScale();
  const [personView, setPersonView] = usePersonView();
  const [showFlow, setShowFlow] = useState(false);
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
    void syncFromAlarms(alarms, hiddenNames);
  }, [alarms, alarmKey, canWrite, syncFromAlarms, hiddenNames]);

  // Zusagen aus BlaulichtSMS und wer hier oder im Besatzungs-Board von Hand
  // nachgetragen wurde; Absagen und zurückgezogene Zusagen nicht.
  // Alphabetisch statt nach Zuordnung: Auf dem Tablet springt sonst die Zeile
  // weg, die man gerade antippt.
  // Fehlen einem Eintrag die Kürzel (älterer Einsatz, Alarm nicht mehr in
  // der Liste, von Hand nachgetragen), kommen sie über den Namen aus dem
  // aktuellen BlaulichtSMS-Stand — für Anzeige, Filter und Vorschlag.
  const catalogQualifications = useCrewQualifications(
    hasFirecall ? firecall.id : undefined,
    crewAssignments,
  );
  const persons = useMemo(() => {
    // Tablets auch dann ausblenden, wenn der Alarm nicht mehr geladen wird
    // und ihr übernommener Eintrag noch in der Besatzung steht.
    const hidden = collectHiddenRecipients(alarms, hiddenNames);
    const confirmed = confirmedCrewAssignments(crewAssignments, alarms).filter(
      (a) => !isHiddenCrewEntry(a, hidden),
    );
    const added = visibleCrewAssignments(crewAssignments, alarms).filter(
      (a) => isManualEntry(a) && !confirmed.includes(a),
    );
    return fillMissingQualifications(
      [...confirmed, ...added].sort((a, b) => a.name.localeCompare(b.name, 'de')),
      catalogQualifications,
    );
  }, [crewAssignments, alarms, catalogQualifications, hiddenNames]);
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
  const filterOptions = useMemo(() => countQualifications(persons), [persons]);
  const entries = useMemo(() => dispatchVehicles(catalogue, vehicles), [catalogue, vehicles]);
  const seatsOf = useCallback((vehicle: Fzg) => vehicleSeats(vehicle, rules), [rules]);
  const overfilled = useMemo(
    () => overfilledVehicles(crewVehicles, crewAssignments, rules),
    [crewVehicles, crewAssignments, rules],
  );
  const crewOf = useCallback(
    (vehicleId?: string) =>
      vehicleId ? crewAssignments.filter((a) => a.vehicleId === vehicleId) : [],
    [crewAssignments],
  );

  // Für Rückgängig: der aktuelle Stand, nicht der beim Vorschlag.
  const crewRef = useRef(crewAssignments);
  useEffect(() => {
    crewRef.current = crewAssignments;
  }, [crewAssignments]);
  const canPropose = !!rules?.stages.length;

  // Ausrückeordnung: aus Alarmstufe und „überörtlich" des Hauptalarms (sonst
  // der Beschreibung des Einsatzes), beides hier umschaltbar.
  const dispatchOrders = useMemo(() => rules?.dispatchOrders ?? [], [rules]);
  // Ort: Koordinaten des Hauptalarms, sonst des Einsatzes; dazu Feuerwehrhaus
  // und Einsatzgebiet der Gruppe (`dispatchContext`).
  const groupId = hasFirecall ? firecall.group : undefined;
  const { standort } = useFahrtenbuchGroupStandort(groupId);
  const serviceArea = useGroupServiceArea(groupId);
  const detected = useMemo(() => {
    if (!dispatchOrders.length) return dispatchContext('');
    const primary = alarms?.length ? pickPrimaryAlarm(alarms) : undefined;
    const text = primary?.alarmText || firecall.description || firecall.name || '';
    const coords = primary?.geolocation?.coordinates ?? primary?.coordinates;
    const position = coords
      ? { lat: coords.lat, lng: coords.lon }
      : typeof firecall.lat === 'number' && typeof firecall.lng === 'number'
        ? { lat: firecall.lat, lng: firecall.lng }
        : undefined;
    return dispatchContext(text, { position, station: standort, area: serviceArea });
  }, [
    dispatchOrders,
    alarms,
    firecall.description,
    firecall.name,
    firecall.lat,
    firecall.lng,
    standort,
    serviceArea,
  ]);
  const [ueberoertlichOverride, setUeberoertlich] = useState<boolean>();
  const [orderOverride, setOrderOverride] = useState<string>();
  const ueberoertlich = ueberoertlichOverride ?? detected.ueberoertlich;
  const dispatchOrder =
    orderOverride === undefined
      ? selectDispatchOrder(dispatchOrders, { level: detected.level, ueberoertlich })
      : dispatchOrders.find((o) => o.id === orderOverride);
  // Für den Monitor, der die Regeln der Gruppe nicht lesen darf.
  usePersistDispatchOrder({
    firecallId: firecall.id,
    stored: firecall.dispatchOrder,
    order: dispatchOrder,
    enabled: hasFirecall && canWrite && rulesLoaded && (!hasAlarm || alarms !== undefined),
  });
  // Fahrzeugspalte in der Reihenfolge der Ausrückeordnung.
  const orderedEntries = useMemo(
    () => sortByDispatchOrder(entries, (e) => e.name, dispatchOrder),
    [entries, dispatchOrder],
  );
  const missingVehicles = (dispatchOrder?.vehicles ?? []).filter(
    (name) => !vehicles.some((v) => v.name === name),
  );

  const proposalInput = useMemo(
    () =>
      rules?.stages.length
        ? buildProposalInput({
            persons,
            vehicles: crewVehicles,
            personal: activePersons,
            rules: withDispatchOrder(rules, dispatchOrder),
          })
        : undefined,
    [rules, dispatchOrder, persons, crewVehicles, activePersons],
  );
  // Was der nächste Druck täte: Sind die Funktionen besetzt (oder für keine
  // mehr jemand da), füllt er die Sitzplätze — der Knopf sagt das dann auch.
  // Ohne aktives Fahrzeug rückt er erst aus und schlägt danach vor.
  const fillsSeats = useMemo(
    () => !!proposalInput && crewVehicles.length > 0 && proposeCrew(proposalInput).mode === 'seats',
    [proposalInput, crewVehicles.length],
  );

  const propose = useCallback(() => {
    if (!proposalInput) return;
    // Gleichstand per Zufall: Sonst kämen immer dieselben zum Zug.
    const proposal = proposeCrew({ ...proposalInput, random: Math.random });
    setOpenSlots(proposal.open);
    if (!proposal.assignments.length) {
      showSnackbar(t('proposalNothing'), 'info');
      return;
    }
    // Vorher merken, was rückgängig zu machen wäre.
    const changes = proposal.assignments.flatMap((a) => {
      const before = crewRef.current.find((c) => c.id === a.personId);
      if (!before) return [];
      return [
        {
          id: a.personId,
          before: {
            vehicleId: before.vehicleId,
            vehicleName: before.vehicleName,
            funktion: before.funktion,
          },
          after: { vehicleId: a.vehicleId, vehicleName: a.vehicleName, funktion: a.funktion },
        },
      ];
    });
    // Ein Batch: Die Einteilung erscheint auf einmal statt Person für Person.
    updateAssignments(changes.map((c) => ({ id: c.id, change: c.after })));
    const undo = () => {
      // Nur wer noch so steht wie vorgeschlagen; von Hand Geändertes bleibt.
      updateAssignments(
        changes
          .filter((change) => {
            const current = crewRef.current.find((c) => c.id === change.id);
            return (
              current &&
              current.vehicleId === change.after.vehicleId &&
              current.funktion === change.after.funktion
            );
          })
          .map((change) => ({ id: change.id, change: change.before })),
      );
      setOpenSlots([]);
    };
    showSnackbar(
      proposal.mode === 'seats'
        ? t('proposalSeats', { count: changes.length })
        : t('proposalPositions', { count: changes.length, open: proposal.open.length }),
      'success',
      { label: t('proposalUndo'), onClick: undo },
      8000,
    );
  }, [proposalInput, showSnackbar, t, updateAssignments]);

  const activate = useCallback(
    (name: string) => {
      addFirecallItem({
        type: 'vehicle',
        name,
        ...catalogueKategorie(catalogue, name),
        fw: 'Neusiedl am See',
        datum: new Date().toISOString(),
        alarmierung: new Date().toISOString(),
        lat: firecall.lat ?? 0,
        lng: firecall.lng ?? 0,
      } as Fzg);
    },
    [addFirecallItem, catalogue, firecall.lat, firecall.lng],
  );

  // „Vorschlag" ohne aktives Fahrzeug: erst die der Ausrückeordnung
  // aktivieren, dann vorschlagen (docs/einteilung-vorschlag.md).
  const crewVehicleNames = useMemo(() => crewVehicles.map((v) => v.name), [crewVehicles]);
  const takesCrew = useCallback(
    (name: string) => nimmtBesatzung({ name, ...catalogueKategorie(catalogue, name) }),
    [catalogue],
  );
  const onAutoActivated = useCallback(
    (order: { name: string; vehicles: string[] }) =>
      showSnackbar(
        t('autoDispatch', { count: order.vehicles.length, name: order.name || t('dispatchOrder') }),
        'info',
      ),
    [showSnackbar, t],
  );
  const proposeOrDispatch = useProposeWithDispatch({
    crewVehicleNames,
    order: dispatchOrder,
    takesCrew,
    personCount: persons.length,
    activate,
    propose,
    onActivated: onAutoActivated,
  });

  // Fahrzeug abnehmen heißt auch: keine Funktion mehr auf ihm. Sonst bliebe
  // jemand ohne Fahrzeug als GK oder MA stehen und zählte im Vorschlag mit.
  const unassignPerson = useCallback(
    (id: string) =>
      updateAssignment(id, { vehicleId: null, vehicleName: '', funktion: DEFAULT_CREW_FUNKTION }),
    [updateAssignment],
  );
  // Ansicht nach Fahrzeug wie am Monitor: Fahrzeuge in der Reihenfolge der
  // Ausrückeordnung, darin Führung zuerst, zuletzt wer noch ohne Fahrzeug ist.
  const personGroups = useMemo(() => {
    const grouped = crewByVehicle(
      sortByDispatchOrder(crewVehicles, (v) => v.name, dispatchOrder),
      persons,
    );
    return [
      ...grouped.vehicles.map(({ vehicle, crew }) => ({
        key: vehicle.id!,
        name: vehicle.name,
        vehicle,
        crew,
      })),
      ...(grouped.unassigned.length
        ? [{ key: '__none__', name: t('withoutVehicle'), vehicle: undefined, crew: grouped.unassigned }]
        : []),
    ];
  }, [crewVehicles, dispatchOrder, persons, t]);
  // Wie im Besatzungs-Board: Die Mannschaft bleibt, sie fällt auf „ohne
  // Fahrzeug" zurück; das Fahrzeug wird weich gelöscht.
  const removeVehicle = useCallback(
    async (vehicle: Fzg) => {
      if (!vehicle.id) return;
      await Promise.all(
        crewAssignments
          .filter((a) => a.vehicleId === vehicle.id && a.id)
          .map((a) => assignVehicle(a.id!, null, '')),
      );
      await updateFirecallItem({ ...vehicle, deleted: true });
    },
    [assignVehicle, crewAssignments, updateFirecallItem],
  );

  // Ohne Besatzung geht nichts verloren, also ohne Rückfrage.
  const requestDeactivate = useCallback(
    (vehicle: Fzg) => {
      if (crewOf(vehicle.id).length === 0) void removeVehicle(vehicle);
      else setToDeactivate(vehicle);
    },
    [crewOf, removeVehicle],
  );

  const deactivate = useCallback(
    async (confirmed: boolean) => {
      const vehicle = toDeactivate;
      setToDeactivate(undefined);
      if (!confirmed || !vehicle) return;
      await removeVehicle(vehicle);
    },
    [removeVehicle, toDeactivate],
  );

  // Alle Zuordnungen lösen: Fahrzeug weg, Funktion zurück auf FM. Die
  // Fahrzeuge bleiben aktiv; Rückgängig stellt nur wieder her, was seither
  // niemand von Hand geändert hat — wie beim Vorschlag.
  const assignedCrew = crewAssignments.filter(
    (a) => a.id && (a.vehicleId || (a.funktion || DEFAULT_CREW_FUNKTION) !== DEFAULT_CREW_FUNKTION),
  );
  const clearAll = useCallback(
    (confirmed: boolean) => {
      setConfirmClear(false);
      if (!confirmed) return;
      const cleared = { vehicleId: null, vehicleName: '', funktion: DEFAULT_CREW_FUNKTION };
      const changes = crewRef.current
        .filter(
          (a) =>
            a.id &&
            (a.vehicleId || (a.funktion || DEFAULT_CREW_FUNKTION) !== DEFAULT_CREW_FUNKTION),
        )
        .map((a) => ({
          id: a.id!,
          before: { vehicleId: a.vehicleId, vehicleName: a.vehicleName, funktion: a.funktion },
        }));
      updateAssignments(changes.map((c) => ({ id: c.id, change: cleared })));
      setOpenSlots([]);
      const undo = () => {
        updateAssignments(
          changes
            .filter((change) => {
              const current = crewRef.current.find((c) => c.id === change.id);
              return current && !current.vehicleId && current.funktion === DEFAULT_CREW_FUNKTION;
            })
            .map((change) => ({ id: change.id, change: change.before })),
        );
      };
      showSnackbar(
        t('clearAllDone', { count: changes.length }),
        'success',
        { label: t('proposalUndo'), onClick: undo },
        8000,
      );
    },
    [showSnackbar, t, updateAssignments],
  );

  if (!hasFirecall) {
    return (
      <Box sx={{ p: 2 }}>
        <Alert severity="info">{t('noFirecall')}</Alert>
      </Box>
    );
  }

  const renderPerson = (person: CrewAssignment) => (
    <PersonRow
      key={person.id ?? person.recipientId}
      person={person}
      vehicles={crewVehicles}
      readOnly={readOnly}
      dimmed={
        filter.size > 0 && !(person.qualifications ?? []).some((q) => filter.has(q.shortForm))
      }
      onAssign={(vehicle) => person.id && assignVehicle(person.id, vehicle.id!, vehicle.name)}
      onFunktion={(funktion) => person.id && updateFunktion(person.id, funktion)}
      onUnassign={() => person.id && unassignPerson(person.id)}
    />
  );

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
          {/* Besetzt nach den Einteilungsregeln der Gruppe; erst die
              Funktionen, sind die besetzt, die Sitzplätze
              (docs/einteilung-vorschlag.md). */}
          {rules && canPropose && (
            <Tooltip title={t('flowShow')}>
              <IconButton
                aria-label={t('flowShow')}
                onClick={() => setShowFlow(true)}
                sx={{ width: 48, height: 48 }}
              >
                <InfoOutlinedIcon />
              </IconButton>
            </Tooltip>
          )}
          {canWrite && (
            <Tooltip title={canPropose ? '' : t('proposalNoRules')}>
              <span>
                <Button
                  variant="contained"
                  startIcon={<AutoFixHighIcon />}
                  disabled={!canPropose}
                  onClick={proposeOrDispatch}
                  sx={{ height: 48 }}
                >
                  {fillsSeats ? t('proposalFill') : t('proposal')}
                </Button>
              </span>
            </Tooltip>
          )}
        </Stack>
        {dispatchOrders.length > 0 && (
          <DispatchOrderBar
            orders={dispatchOrders}
            level={detected.level}
            selectedId={dispatchOrder?.id ?? NO_DISPATCH_ORDER}
            onSelect={setOrderOverride}
            ueberoertlich={ueberoertlich}
            basis={ueberoertlichOverride === undefined ? detected.basis : 'manual'}
            onUeberoertlich={(value) => {
              setUeberoertlich(value);
              // Die Regel folgt wieder dem Merker, wenn man ihn umschaltet.
              setOrderOverride(undefined);
            }}
          />
        )}
        {openSlots.length > 0 && (
          <Alert severity="warning" onClose={() => setOpenSlots([])}>
            {t('proposalOpen', {
              list: openSlots
                .map((slot) =>
                  slot.kind === 'seat'
                    ? `${t('proposalSeat')} ${slot.vehicleName}`
                    : `${funktionen.get(slot.funktion).shortForm} ${slot.vehicleName}`,
                )
                .join(', '),
            })}
          </Alert>
        )}
        {/* Kein harter Block: Erst zu viele zuteilen und dann umverteilen
            soll gehen, der Hinweis bleibt, bis es passt. */}
        {overfilled.length > 0 && (
          <Alert severity="warning">
            {t('overfilled', {
              list: overfilled
                .map((v) => t('overfilledItem', { name: v.name, count: v.count, seats: v.seats }))
                .join(', '),
            })}
          </Alert>
        )}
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
                total={persons.length}
                selected={filter}
                onToggle={toggleFilter}
                onReset={() => setFilter(new Set())}
              />
            )}
          </Box>
          <ViewControl view={personView} onChange={setPersonView} />
          <ScaleControl scale={personScale} onChange={setPersonScale} />
          {canWrite && (
            <Tooltip title={t('clearAll')}>
              <span>
                <IconButton
                  aria-label={t('clearAll')}
                  disabled={assignedCrew.length === 0}
                  onClick={() => setConfirmClear(true)}
                  sx={{ width: 48, height: 48 }}
                >
                  <PlaylistRemoveIcon />
                </IconButton>
              </span>
            </Tooltip>
          )}
        </Stack>
        {readOnly && <Alert severity="info">{t('readOnly')}</Alert>}
        {/* Einmal über der Liste statt in jeder Karte: Ohne aktives Fahrzeug
            hat keine Karte etwas zum Antippen. */}
        {!readOnly && persons.length > 0 && crewVehicles.length === 0 && (
          <Alert severity="info">{t('activateFirst')}</Alert>
        )}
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
        <Box data-testid="dispatch-persons" style={{ zoom: personScale }}>
          {personView === 'vehicles' ? (
            <Stack spacing={2}>
              {personGroups.map((group) => (
                <Box key={group.key} data-testid="dispatch-group">
                  {/* Das Fahrzeug als deutliche Überschrift mit Linie: Die
                      Gruppen sollen sich auf einen Blick trennen lassen. */}
                  <Typography
                    component="h3"
                    variant="h5"
                    color={group.key === '__none__' ? 'text.secondary' : 'primary'}
                    sx={{
                      fontWeight: 700,
                      fontSize: { xs: '1.6rem', xl: '1.9rem' },
                      mb: 1,
                      pb: 0.5,
                      borderBottom: 3,
                      borderColor: group.key === '__none__' ? 'divider' : 'primary.main',
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      columnGap: 1,
                    }}
                  >
                    <span data-testid="group-name">{group.name}</span>
                    <span aria-hidden>·</span>
                    {/* Zahl und Funktionen wie in der Fahrzeugspalte. */}
                    <VehicleCrewSummary
                      large
                      crew={group.crew}
                      seats={group.vehicle && seatsOf(group.vehicle)}
                      replacedBy={group.vehicle && replacedBy}
                    />
                  </Typography>
                  {(() => {
                    const over = overfilled.find((v) => v.vehicleId === group.key);
                    return over ? (
                      <Chip
                        color="warning"
                        icon={<WarningAmberIcon />}
                        label={t('overfilledShort', { count: over.count, seats: over.seats })}
                        sx={{ mb: 1, fontWeight: 700 }}
                      />
                    ) : null;
                  })()}
                  <Box sx={PERSON_GRID_SX}>{group.crew.map(renderPerson)}</Box>
                </Box>
              ))}
            </Stack>
          ) : (
            <Box sx={PERSON_GRID_SX}>{persons.map(renderPerson)}</Box>
          )}
        </Box>
      </Stack>

      <Box sx={{ order: { xs: 1, md: 2 } }}>
        <VehicleColumn
          entries={orderedEntries}
          crewOf={crewOf}
          readOnly={readOnly}
          onActivate={activate}
          onDeactivate={requestDeactivate}
          replacedBy={replacedBy}
          missing={missingVehicles}
          onActivateMissing={() => missingVehicles.forEach(activate)}
          seatsOf={seatsOf}
        />
      </Box>

      {showFlow && rules && (
        <RulesFlowDialog rules={rules} persons={persons} onClose={() => setShowFlow(false)} />
      )}
      {toDeactivate && (
        <ConfirmDialog
          title={t('deactivateTitle', { name: toDeactivate.name })}
          text={t('deactivateText', { count: crewOf(toDeactivate.id).length })}
          yes={t('deactivate')}
          no={t('cancel')}
          onConfirm={(confirmed) => void deactivate(confirmed)}
        />
      )}
      {confirmClear && (
        <ConfirmDialog
          title={t('clearAllTitle')}
          text={t('clearAllText', { count: assignedCrew.length })}
          yes={t('clearAllConfirm')}
          no={t('cancel')}
          onConfirm={clearAll}
        />
      )}
    </Box>
  );
}
