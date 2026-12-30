import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormLabel from '@mui/material/FormLabel';
import InputLabel from '@mui/material/InputLabel';
import MenuItem from '@mui/material/MenuItem';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { formatTimestamp } from '../../common/time-format';
import { FirecallLayer } from '../firebase/firestore';
import {
  CustomSampleRate,
  isCustomSampleRate,
  RadiacodeDeviceRef,
  SampleRate,
  SampleRateSpec,
} from '../../hooks/radiacode/types';
import { RadiacodeStatus } from '../../hooks/radiacode/useRadiacodeDevice';

/** `both` records with the Radiacode and the gas detector at the same time. */
export type TrackMode = 'gps' | 'radiacode' | 'gas' | 'both';

export type LayerChoice =
  | { type: 'existing'; id: string }
  | { type: 'new'; name: string };

export interface TrackStartConfig {
  mode: TrackMode;
  /** Layer of the Radiacode, `null` if it does not record. */
  layer: LayerChoice | null;
  /** Layer of the gas detector, `null` if it does not record. */
  gasLayer: LayerChoice | null;
  sampleRate: SampleRateSpec;
  device: RadiacodeDeviceRef | null;
}

export interface TrackStartDialogProps {
  open: boolean;
  /** Preselected, e.g. the device of the widget the dialog is opened from. */
  initialMode?: TrackMode;
  onClose: () => void;
  onStart: (config: TrackStartConfig) => void;
  existingRadiacodeLayers?: FirecallLayer[];
  defaultDevice?: RadiacodeDeviceRef | null;
  onRequestDevice?: () => void;
  radiacodeStatus?: RadiacodeStatus;
  gas?: GasTrackProps;
}

export interface GasTrackProps {
  layers: FirecallLayer[];
  /** Connected and at least one reading received. */
  ready: boolean;
  /** Connection attempt running, so the connect button rests. */
  busy: boolean;
  supported: boolean;
  /** Why connecting is not possible or has failed. */
  problem?: string;
  deviceName?: string;
  onConnect: () => void;
}

const NO_GAS: GasTrackProps = {
  layers: [],
  ready: false,
  busy: false,
  supported: false,
  onConnect: () => {},
};

const RADIACODE_STATUS_LABEL: Record<RadiacodeStatus, string> = {
  idle: 'Nicht verbunden',
  scanning: 'Suche Gerät…',
  connecting: 'Verbinde…',
  connected: 'Verbunden',
  reconnecting: 'Verbinde neu…',
  unavailable: 'Gerät nicht erreichbar',
  error: 'Fehler',
};

const RADIACODE_STATUS_COLOR: Record<
  RadiacodeStatus,
  'default' | 'success' | 'warning' | 'error'
> = {
  idle: 'default',
  scanning: 'warning',
  connecting: 'warning',
  connected: 'success',
  reconnecting: 'warning',
  unavailable: 'error',
  error: 'error',
};

const NEW_LAYER_VALUE = '__new__';

/** Existing layer or the name of a new one, for one measuring device. */
function LayerSelect({
  id,
  label,
  nameLabel,
  layers,
  selection,
  name,
  onSelect,
  onNameChange,
}: {
  id: string;
  label: string;
  nameLabel: string;
  layers: FirecallLayer[];
  selection: string;
  name: string;
  onSelect: (value: string) => void;
  onNameChange: (value: string) => void;
}) {
  return (
    <>
      <FormControl fullWidth>
        <InputLabel id={id}>{label}</InputLabel>
        <Select
          labelId={id}
          label={label}
          value={selection}
          onChange={(e) => onSelect(e.target.value)}
        >
          {layers.map((l) => (
            <MenuItem key={l.id} value={l.id}>
              {l.name}
            </MenuItem>
          ))}
          <MenuItem value={NEW_LAYER_VALUE}>Neuer Layer…</MenuItem>
        </Select>
      </FormControl>

      {selection === NEW_LAYER_VALUE && (
        <TextField
          label={nameLabel}
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          fullWidth
        />
      )}
    </>
  );
}

function layerChoice(
  selection: string,
  name: string,
  defaultName: string,
): LayerChoice {
  return selection === NEW_LAYER_VALUE
    ? { type: 'new', name: name.trim() || defaultName }
    : { type: 'existing', id: selection };
}

type RateKind = SampleRate | 'custom';

export default function TrackStartDialog({
  open,
  initialMode = 'gps',
  onClose,
  onStart,
  existingRadiacodeLayers = [],
  defaultDevice = null,
  onRequestDevice,
  radiacodeStatus = 'idle',
  gas = NO_GAS,
}: TrackStartDialogProps) {
  const t = useTranslations('gasmessung');
  const [mode, setMode] = useState<TrackMode>(initialMode);
  const withRadiacode = mode === 'radiacode' || mode === 'both';
  const withGas = mode === 'gas' || mode === 'both';

  const defaultNewLayerName = useMemo(
    () => `Messung ${formatTimestamp(new Date())}`,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [open],
  );
  const defaultGasLayerName = useMemo(
    () => t('defaultLayerName', { time: formatTimestamp(new Date()) }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [open, t],
  );

  const [layerSelection, setLayerSelection] = useState<string>(NEW_LAYER_VALUE);
  const [newLayerName, setNewLayerName] = useState<string>(defaultNewLayerName);
  const [gasSelection, setGasSelection] = useState<string>(NEW_LAYER_VALUE);
  const [gasLayerName, setGasLayerName] = useState<string>(defaultGasLayerName);
  const [sampleRate, setSampleRate] = useState<SampleRate>('normal');
  const [rateKind, setRateKind] = useState<RateKind>('normal');
  const [customInterval, setCustomInterval] = useState<string>('');
  const [customDistance, setCustomDistance] = useState<string>('');
  const [customDose, setCustomDose] = useState<string>('');

  const handleModeChange = (value: TrackMode) => {
    setMode(value);
    setLayerSelection(NEW_LAYER_VALUE);
    setNewLayerName(defaultNewLayerName);
    setGasSelection(NEW_LAYER_VALUE);
    setGasLayerName(defaultGasLayerName);
  };

  const handleRateKindChange = (value: RateKind) => {
    setRateKind(value);
    if (value === 'custom') {
      // Fresh start per plan: clear custom fields when switching to Custom mode.
      setCustomInterval('');
      setCustomDistance('');
      setCustomDose('');
    } else {
      setSampleRate(value);
    }
  };

  /** The sampling rate follows the layer chosen last; it applies to both devices. */
  const adoptSampleRate = (value: string, layers: FirecallLayer[]) => {
    if (value === NEW_LAYER_VALUE) {
      setSampleRate('normal');
      setRateKind('normal');
      setCustomInterval('');
      setCustomDistance('');
      setCustomDose('');
    } else {
      const chosen = layers.find((l) => l.id === value);
      if (chosen?.sampleRate) {
        if (isCustomSampleRate(chosen.sampleRate)) {
          setRateKind('custom');
          setCustomInterval(
            chosen.sampleRate.intervalSec !== undefined
              ? String(chosen.sampleRate.intervalSec)
              : '',
          );
          setCustomDistance(
            chosen.sampleRate.distanceM !== undefined
              ? String(chosen.sampleRate.distanceM)
              : '',
          );
          setCustomDose(
            chosen.sampleRate.doseRateDeltaUSvH !== undefined
              ? String(chosen.sampleRate.doseRateDeltaUSvH)
              : '',
          );
        } else {
          setSampleRate(chosen.sampleRate);
          setRateKind(chosen.sampleRate);
          setCustomInterval('');
          setCustomDistance('');
          setCustomDose('');
        }
      }
    }
  };

  const parsePositive = (s: string): number | undefined => {
    if (s.trim() === '') return undefined;
    const n = Number(s);
    return Number.isFinite(n) && n > 0 ? n : undefined;
  };

  const buildSampleRate = (): SampleRateSpec => {
    if (rateKind !== 'custom') return sampleRate;
    const out: CustomSampleRate = { kind: 'custom' };
    const i = parsePositive(customInterval);
    const d = parsePositive(customDistance);
    if (i !== undefined) out.intervalSec = i;
    if (d !== undefined) out.distanceM = d;
    if (withRadiacode) {
      const dose = parsePositive(customDose);
      if (dose !== undefined) out.doseRateDeltaUSvH = dose;
    }
    return out;
  };

  const handleStart = () => {
    onStart({
      mode,
      layer: withRadiacode
        ? layerChoice(layerSelection, newLayerName, defaultNewLayerName)
        : null,
      gasLayer: withGas
        ? layerChoice(gasSelection, gasLayerName, defaultGasLayerName)
        : null,
      sampleRate: buildSampleRate(),
      device: withRadiacode ? defaultDevice : null,
    });
  };

  const customEmpty =
    rateKind === 'custom' &&
    customInterval.trim() === '' &&
    customDistance.trim() === '' &&
    // A dose rate alone would never trigger a point of the gas detector.
    (mode !== 'radiacode' || customDose.trim() === '');
  const radiacodeGate =
    withRadiacode && radiacodeStatus !== 'connected';
  const gasGate = withGas && !gas.ready;
  const startDisabled = radiacodeGate || gasGate || customEmpty;
  const startDisabledTooltip = radiacodeGate
    ? 'Radiacode nicht verbunden — bitte zuerst verbinden'
    : gasGate
      ? t('notConnected')
    : customEmpty
      ? 'Mindestens ein Schwellwert erforderlich'
      : '';

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Aufzeichnung starten</DialogTitle>
      <DialogContent>
        <Stack spacing={3} sx={{ mt: 1 }}>
          <FormControl>
            <FormLabel id="track-mode-label">Modus</FormLabel>
            <RadioGroup
              aria-labelledby="track-mode-label"
              value={mode}
              onChange={(e) => handleModeChange(e.target.value as TrackMode)}
            >
              <FormControlLabel
                value="gps"
                control={<Radio />}
                label="GPS-Track"
              />
              <FormControlLabel
                value="radiacode"
                control={<Radio />}
                label="Strahlenmessung (Radiacode)"
              />
              <FormControlLabel
                value="gas"
                control={<Radio />}
                label={t('trackMode')}
              />
              <FormControlLabel
                value="both"
                control={<Radio />}
                label={t('trackModeBoth')}
              />
            </RadioGroup>
          </FormControl>

          {withRadiacode && (
            <LayerSelect
              id="track-layer-label"
              label={withGas ? t('radiacodeLayer') : 'Layer'}
              nameLabel={
                withGas ? t('newRadiacodeLayer') : 'Name des neuen Layers'
              }
              layers={existingRadiacodeLayers}
              selection={layerSelection}
              name={newLayerName}
              onSelect={(value) => {
                setLayerSelection(value);
                adoptSampleRate(value, existingRadiacodeLayers);
              }}
              onNameChange={setNewLayerName}
            />
          )}
          {withGas && (
            <LayerSelect
              id="track-gas-layer-label"
              label={withRadiacode ? t('gasLayer') : 'Layer'}
              nameLabel={
                withRadiacode ? t('newGasLayer') : 'Name des neuen Layers'
              }
              layers={gas.layers}
              selection={gasSelection}
              name={gasLayerName}
              onSelect={(value) => {
                setGasSelection(value);
                adoptSampleRate(value, gas.layers);
              }}
              onNameChange={setGasLayerName}
            />
          )}

          <FormControl>
            <FormLabel id="track-rate-label">Messrate</FormLabel>
            <RadioGroup
              aria-labelledby="track-rate-label"
              row
              value={rateKind}
              onChange={(e) =>
                handleRateKindChange(e.target.value as RateKind)
              }
            >
              <FormControlLabel
                value="niedrig"
                control={<Radio />}
                label="Niedrig"
              />
              <FormControlLabel
                value="normal"
                control={<Radio />}
                label="Normal"
              />
              <FormControlLabel
                value="hoch"
                control={<Radio />}
                label="Hoch"
              />
              <FormControlLabel
                value="custom"
                control={<Radio />}
                label="Custom"
              />
            </RadioGroup>
          </FormControl>

          {rateKind === 'custom' && (
            <Stack spacing={2}>
              <TextField
                label="Zeitintervall (s)"
                type="number"
                value={customInterval}
                onChange={(e) => setCustomInterval(e.target.value)}
                slotProps={{ htmlInput: { min: 0, step: 'any' } }}
                fullWidth
              />
              <TextField
                label="Abstand (m)"
                type="number"
                value={customDistance}
                onChange={(e) => setCustomDistance(e.target.value)}
                slotProps={{ htmlInput: { min: 0, step: 'any' } }}
                fullWidth
              />
              {withRadiacode && (
                <TextField
                  label="Dosisleistungs-Delta (µSv/h)"
                  type="number"
                  value={customDose}
                  onChange={(e) => setCustomDose(e.target.value)}
                  slotProps={{ htmlInput: { min: 0, step: 'any' } }}
                  fullWidth
                />
              )}
            </Stack>
          )}

          {withRadiacode && (
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 2,
              }}
            >
              <Box>
                <Typography variant="body2" color="text.secondary">
                  Gerät
                </Typography>
                <Typography variant="body1">
                  {defaultDevice
                    ? `${defaultDevice.name} (${defaultDevice.serial})`
                    : 'Kein Standardgerät'}
                </Typography>
                <Chip
                  size="small"
                  sx={{ mt: 1 }}
                  color={RADIACODE_STATUS_COLOR[radiacodeStatus]}
                  label={RADIACODE_STATUS_LABEL[radiacodeStatus]}
                />
              </Box>
              <Button onClick={() => onRequestDevice?.()} variant="outlined">
                Wechseln
              </Button>
            </Box>
          )}

          {withGas && gas.problem && (
            <Alert severity="error">{gas.problem}</Alert>
          )}
          {withGas && (
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 2,
              }}
            >
              <Box>
                <Typography variant="body2" color="text.secondary">
                  {t('deviceLabel')}
                </Typography>
                <Typography variant="body1">
                  {gas.ready
                    ? gas.deviceName
                    : t(gas.busy ? 'status.connecting' : 'noDevice')}
                </Typography>
              </Box>
              {!gas.ready && (
                <Button
                  onClick={gas.onConnect}
                  disabled={gas.busy || !gas.supported}
                  variant="outlined"
                >
                  {t('connect')}
                </Button>
              )}
            </Box>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Abbrechen</Button>
        {startDisabled ? (
          <Tooltip title={startDisabledTooltip}>
            <span>
              <Button disabled variant="contained">
                Starten
              </Button>
            </span>
          </Tooltip>
        ) : (
          <Button onClick={handleStart} variant="contained">
            Starten
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
