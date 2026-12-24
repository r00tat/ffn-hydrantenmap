'use client';

import { useEffect, useMemo, useRef } from 'react';
import { buildWearContext } from '../../common/wearContext';
import useFirebaseLogin from '../../hooks/useFirebaseLogin';
import useFirecall from '../../hooks/useFirecall';
import useFirecallWriteAccess from '../../hooks/useFirecallWriteAccess';
import { updateWearContext } from '../../lib/nativeWear';
import { useGasDetector } from '../providers/GasDetectorProvider';
import { useRadiacode } from '../providers/RadiacodeProvider';

/**
 * Hands the selected firecall and the layer templates to the Android app, which
 * serves the watch from there even while this page sleeps (docs/wear-os.md).
 *
 * The **selected** firecall, unlike the status widget: the watch starts
 * recordings, and those belong where the phone is working.
 */
export default function WearContextSync() {
  const firecall = useFirecall();
  const canWrite = useFirecallWriteAccess();
  const { email } = useFirebaseLogin();
  const { device: radiacodeDevice } = useRadiacode();
  const { device: gasDevice, reading } = useGasDetector();
  const lastSent = useRef('');

  const gasDeviceLabel = gasDevice
    ? [gasDevice.name, reading?.serial].filter(Boolean).join(' ')
    : undefined;
  // Readings arrive every second, the context hardly ever changes with them.
  const serialized = useMemo(() => {
    const context = buildWearContext({
      firecall,
      firestoreDb: process.env.NEXT_PUBLIC_FIRESTORE_DB || '',
      creator: email ?? '',
      canWrite,
      radiacodeDevice,
      gasDeviceLabel,
      gasChannels: reading?.channels,
    });
    return context ? JSON.stringify(context) : '';
  }, [firecall, email, canWrite, radiacodeDevice, gasDeviceLabel, reading]);

  useEffect(() => {
    if (!serialized || serialized === lastSent.current) return;
    lastSent.current = serialized;
    updateWearContext(JSON.parse(serialized)).catch((error: unknown) => {
      lastSent.current = '';
      console.warn('[Wear] updating the context failed', error);
    });
  }, [serialized]);

  return null;
}
