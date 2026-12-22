'use client';

import Alert from '@mui/material/Alert';
import AlertTitle from '@mui/material/AlertTitle';
import Button from '@mui/material/Button';
import Snackbar from '@mui/material/Snackbar';
import { useTranslations } from 'next-intl';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useFirecallId } from '../../hooks/useFirecall';
import useFirecallWriteAccess from '../../hooks/useFirecallWriteAccess';
import {
  GasAlarmEvent,
  GasAlarms,
  loadGasAlarms,
  restartClearing,
  storeGasAlarms,
  updateGasAlarms,
} from '../../hooks/gasdetector/gasAlarms';
import {
  channelLabel,
  displayUnit,
  formatChannelValue,
  STALE_AFTER_MS,
  withoutStaleValues,
} from '../../hooks/gasdetector/reading';
import { GasChannelReading } from '../../hooks/gasdetector/types';
import useLocationDiary from '../Einsatzorte/useLocationDiary';
import { useGasDetector } from '../providers/GasDetectorProvider';
import { useSnackbar } from '../providers/SnackbarProvider';

const CHECK_INTERVAL_MS = 1_000;

function valueText(channel: GasChannelReading): string {
  return `${channelLabel(channel)} ${formatChannelValue(channel)} ${displayUnit(channel.unit)}`;
}

function ConnectedGasAlarmWatcher() {
  const t = useTranslations('gasmessung.alarm');
  const { device, reading, resumed } = useGasDetector();
  const firecallId = useFirecallId();
  const canWrite = useFirecallWriteAccess();
  const addDiary = useLocationDiary();
  const showSnackbar = useSnackbar();
  // Only a connection that outlived the page continues its alarms.
  const [alarms, setAlarms] = useState<GasAlarms>(() =>
    resumed ? loadGasAlarms() : {},
  );
  const alarmsRef = useRef(alarms);
  const lastCheckRef = useRef(0);
  const [hidden, setHidden] = useState(false);

  // Replaces what an earlier connection may have left behind.
  useEffect(() => storeGasAlarms(alarmsRef.current), []);

  const report = (event: GasAlarmEvent, allValues: string) => {
    const text = t(event.kind, {
      value: valueText(event.channel),
      stage: event.labels.join(' + '),
    });
    if (event.kind === 'raised') {
      setHidden(false);
      navigator.vibrate?.([400, 200, 400]);
    } else {
      showSnackbar(text, 'success');
    }
    if (canWrite && firecallId !== 'unknown') {
      void addDiary(
        text,
        t('diaryDetails', { device: device?.name ?? '', values: allValues }),
        event.at,
      );
    }
  };

  const check = useEffectEvent(() => {
    if (!reading) return;
    const now = Date.now();
    const current = withoutStaleValues(reading, now);
    // The page slept: nobody watched the values in between.
    const gap = now - lastCheckRef.current > STALE_AFTER_MS;
    lastCheckRef.current = now;
    const next = updateGasAlarms(
      gap ? restartClearing(alarmsRef.current) : alarmsRef.current,
      current,
      now,
    );
    alarmsRef.current = next.alarms;
    storeGasAlarms(next.alarms);
    setAlarms(next.alarms);
    const allValues = current.channels.map(valueText).join(' | ');
    next.events.forEach((event) => report(event, allValues));
  });

  useEffect(() => {
    if (!reading) {
      alarmsRef.current = restartClearing(alarmsRef.current);
      return;
    }
    check();
    // The device only reports changes, the all-clear is due without one.
    const timer = setInterval(() => check(), CHECK_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [reading]);

  const active = Object.values(alarms);
  return (
    <Snackbar
      open={active.length > 0 && !hidden}
      anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
      sx={{ mt: 7 }}
    >
      <Alert
        severity={active.some((a) => a.severe) ? 'error' : 'warning'}
        variant="filled"
        role="alert"
        action={
          <Button color="inherit" size="small" onClick={() => setHidden(true)}>
            {t('hide')}
          </Button>
        }
      >
        <AlertTitle>{t('title')}</AlertTitle>
        {active.map((a) => (
          <div key={a.channel.id}>
            {reading ? valueText(a.channel) : channelLabel(a.channel)} (
            {a.labels.join(' + ')})
          </div>
        ))}
        {!reading && <div>{t('connectionLost')}</div>}
      </Alert>
    </Snackbar>
  );
}

/**
 * Shows threshold alarms of the gas detector on every page and records them,
 * as well as the all-clear, in the diary of the current firecall. Disconnecting
 * on purpose ends the watch, a lost connection does not.
 */
export default function GasAlarmWatcher() {
  const { status, device } = useGasDetector();
  // The device is known as soon as it is clear whether the connection resumed.
  return status === 'idle' || !device ? null : <ConnectedGasAlarmWatcher />;
}
