import PauseIcon from '@mui/icons-material/Pause';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import RadioButtonCheckedIcon from '@mui/icons-material/RadioButtonChecked';
import Box from '@mui/material/Box';
import Fab from '@mui/material/Fab';
import Stack from '@mui/material/Stack';
import Tooltip from '@mui/material/Tooltip';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createGasLayer } from '../../hooks/gasdetector/reading';
import { loadDefaultDevice } from '../../hooks/radiacode/devicePreference';
import {
  RADIACODE_DEMO_DEVICE,
  useRadiacodeDemo,
} from '../../hooks/radiacode/radiacodeDemo';
import { createRadiacodeLayer } from '../../hooks/radiacode/layerFactory';
import { RadiacodeDeviceRef } from '../../hooks/radiacode/types';
import { useFirecallId } from '../../hooks/useFirecall';
import useFirecallItemAdd from '../../hooks/useFirecallItemAdd';
import { useFirecallLayersSorted } from '../../hooks/useFirecallLayers';
import { useGasDetector } from '../providers/GasDetectorProvider';
import { useGpsProvider } from '../providers/GpsProvider';
import { usePositionContext } from '../providers/PositionProvider';
import { useRadiacode } from '../providers/RadiacodeProvider';
import { useSnackbar } from '../providers/SnackbarProvider';
import GasLiveWidget from './GasLiveWidget';
import RadiacodeLiveWidget from './RadiacodeLiveWidget';
import TrackStartDialog, { TrackStartConfig } from './TrackStartDialog';

export default function RecordButton() {
  const [position, isPositionSet, , enableTracking, isPositionPending] =
    usePositionContext();
  const {
    isRecording,
    isPaused,
    canPause,
    tracks,
    startGpsRecording,
    startRadiacodeRecording,
    startGasRecording,
    stopRecording,
    pauseRecording,
    resumeRecording,
  } = useGpsProvider();

  const sortedLayers = useFirecallLayersSorted();
  const addFirecallItem = useFirecallItemAdd();
  const firecallId = useFirecallId();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [pendingDialogOpen, setPendingDialogOpen] = useState(false);
  const [defaultDevice, setDefaultDevice] = useState<RadiacodeDeviceRef | null>(
    null,
  );

  useEffect(() => {
    loadDefaultDevice().then(setDefaultDevice);
  }, []);

  // Automatically open the dialog once the position is available if the user
  // clicked the button while it was still pending.
  useEffect(() => {
    if (pendingDialogOpen && isPositionSet) {
      setTimeout(() => {
        setPendingDialogOpen(false);
        setDialogOpen(true);
      }, 0);
    } else if (pendingDialogOpen && !isPositionPending && !isPositionSet) {
      setTimeout(() => {
        setPendingDialogOpen(false);
      }, 0);
    }
  }, [isPositionSet, pendingDialogOpen, isPositionPending]);

  const { status: radiacodeStatus, scan, connectDevice } = useRadiacode();
  const { enabled: radiacodeSimulated } = useRadiacodeDemo();

  const existingRadiacodeLayers = useMemo(
    () => sortedLayers.filter((l) => l.layerType === 'radiacode'),
    [sortedLayers],
  );

  const {
    status: gasStatus,
    device: gasDevice,
    reading: gasReading,
    support: gasSupport,
    error: gasError,
    failure: gasFailure,
    connect: connectGas,
  } = useGasDetector();
  const t = useTranslations('gasmessung');
  const tRecording = useTranslations('recording');
  const showSnackbar = useSnackbar();
  const gasProblem =
    gasSupport === 'unsupported' || gasSupport === 'appOutdated'
      ? t(gasSupport)
      : gasFailure
        ? t(`failure.${gasFailure}`)
        : gasError;
  const gasLayers = useMemo(
    () => sortedLayers.filter((l) => l.layerType === 'gas'),
    [sortedLayers],
  );
  const gasReady = !!gasReading?.channels.length;

  const handleRequestDevice = useCallback(async () => {
    const scanned = await scan();
    if (scanned) {
      setDefaultDevice(scanned);
    }
  }, [scan]);

  const startGas = useCallback(
    async ({ gasLayer, sampleRate }: TrackStartConfig) => {
      if (!gasLayer) return;
      try {
        let gasLayerId: string;
        if (gasLayer.type === 'new') {
          const layer = createGasLayer(
            gasLayer.name,
            gasReading?.channels ?? [],
          );
          layer.sampleRate = sampleRate;
          gasLayerId = (await addFirecallItem(layer)).id;
        } else {
          gasLayerId = gasLayer.id;
        }
        await startGasRecording(gasLayerId, sampleRate);
      } catch (err) {
        console.error('[GasDetector] starting the recording failed', err);
        showSnackbar(t('startFailed'), 'error');
      }
    },
    [addFirecallItem, gasReading, showSnackbar, startGasRecording, t],
  );

  const startRadiacode = useCallback(
    async ({ device, layer: choice, sampleRate }: TrackStartConfig) => {
      if (!device || !choice) return;
      let targetLayerId: string;
      if (choice.type === 'new') {
        const layer = createRadiacodeLayer(choice.name);
        layer.sampleRate = sampleRate;
        targetLayerId = (await addFirecallItem(layer)).id;
      } else {
        targetLayerId = choice.id;
      }

      try {
        await connectDevice(device);
        await startRadiacodeRecording(device, targetLayerId, sampleRate);
      } catch (err) {
        console.error('[RADIACODE] connect failed', err);
      }
    },
    [addFirecallItem, connectDevice, startRadiacodeRecording],
  );

  const handleStart = useCallback(
    async (config: TrackStartConfig) => {
      setDialogOpen(false);
      if (config.mode === 'gps') {
        await startGpsRecording('', config.sampleRate);
        return;
      }
      // One device that fails must not keep the other from recording.
      if (config.mode !== 'radiacode') await startGas(config);
      if (config.mode !== 'gas') await startRadiacode(config);
    },
    [startGpsRecording, startGas, startRadiacode],
  );

  const handleStop = useCallback(() => {
    stopRecording();
  }, [stopRecording]);

  const handlePauseToggle = useCallback(async () => {
    try {
      await (isPaused ? resumeRecording() : pauseRecording());
    } catch (err) {
      console.error('[Recording] pausing or resuming failed', err);
      showSnackbar(tRecording('pauseFailed'), 'error');
    }
  }, [isPaused, pauseRecording, resumeRecording, showSnackbar, tRecording]);

  const handleClick = useCallback(
    (event: React.MouseEvent) => {
      event.preventDefault();
      if (isRecording) {
        handleStop();
      } else if (!isPositionSet) {
        enableTracking();
        setPendingDialogOpen(true);
      } else {
        setDialogOpen(true);
      }
    },
    [isRecording, isPositionSet, enableTracking, handleStop],
  );

  return (
    <>
      <Box
        sx={{
          position: 'absolute',
          bottom: 160,
          left: 16,
          display: 'flex',
          gap: 1,
        }}
      >
        <Tooltip
          title={
            isPositionPending
              ? 'Position wird ermittelt …'
              : !isPositionSet
                ? 'Position aktivieren, um Aufzeichnung zu starten'
                : 'Aufzeichnung'
          }
        >
          <Fab
            color={isRecording ? 'warning' : 'default'}
            aria-label="add"
            size="small"
            onClick={handleClick}
          >
            <RadioButtonCheckedIcon />
          </Fab>
        </Tooltip>
        {isRecording && canPause && (
          <Tooltip title={tRecording(isPaused ? 'resume' : 'pause')}>
            <Fab
              color={isPaused ? 'primary' : 'default'}
              aria-label={tRecording(isPaused ? 'resume' : 'pause')}
              size="small"
              onClick={() => void handlePauseToggle()}
            >
              {isPaused ? <PlayArrowIcon /> : <PauseIcon />}
            </Fab>
          </Tooltip>
        )}
      </Box>
      <Stack
        spacing={1}
        sx={{ position: 'absolute', bottom: 120, left: canPause ? 112 : 80 }}
      >
        <RadiacodeLiveWidget visible={!!tracks.radiacode} />
        <GasLiveWidget visible={!!tracks.gas} />
      </Stack>
      <TrackStartDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        onStart={handleStart}
        existingRadiacodeLayers={existingRadiacodeLayers}
        defaultDevice={
          radiacodeSimulated ? RADIACODE_DEMO_DEVICE : defaultDevice
        }
        onRequestDevice={handleRequestDevice}
        radiacodeStatus={radiacodeStatus}
        gas={{
          layers: gasLayers,
          ready: gasReady,
          busy: gasStatus !== 'idle' && gasStatus !== 'error',
          supported: gasSupport === 'supported',
          problem: gasProblem ?? undefined,
          deviceName: gasDevice?.name,
          onConnect: () => void connectGas(),
        }}
      />
    </>
  );
}
