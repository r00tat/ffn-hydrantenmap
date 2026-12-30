'use client';

import { useTranslations } from 'next-intl';
import { useRadiacode } from '../providers/RadiacodeProvider';
import MeasurementDiaryButton from './MeasurementDiaryButton';
import { buildRadiationDiaryEntry } from './measurementDiaryEntry';

/** Puts the current measurement of the Radiacode into the diary. */
export default function RadiationDiaryButton() {
  const t = useTranslations('measurementDiary');
  const { status, device, measurement } = useRadiacode();
  const connected = status === 'connected';
  const deviceName = [device?.name || 'Radiacode', device?.serial && `(${device.serial})`]
    .filter(Boolean)
    .join(' ');
  return (
    <MeasurementDiaryButton
      connected={connected}
      buildEntry={(at) =>
        // While reconnecting the last measurement is still there.
        buildRadiationDiaryEntry(connected ? measurement : null, deviceName, at, t)
      }
    />
  );
}
