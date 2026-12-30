'use client';

import { useTranslations } from 'next-intl';
import { useGasDetector } from '../providers/GasDetectorProvider';
import MeasurementDiaryButton from './MeasurementDiaryButton';
import { buildGasDiaryEntry } from './measurementDiaryEntry';

/** Puts the current readings of the gas detector into the diary. */
export default function GasDiaryButton() {
  const t = useTranslations('measurementDiary');
  const { status, device, reading } = useGasDetector();
  return (
    <MeasurementDiaryButton
      connected={status === 'connected'}
      buildEntry={(at) =>
        buildGasDiaryEntry(reading, device?.name || reading?.model || 'X-am', at, t)
      }
    />
  );
}
