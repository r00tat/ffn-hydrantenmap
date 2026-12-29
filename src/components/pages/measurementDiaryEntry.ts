import type { useTranslations } from 'next-intl';
import {
  formatDose,
  formatDoseRate,
  formatDuration,
  formatRelativeError,
} from '../../common/doseFormat';
import {
  channelLabel,
  channelStateLabels,
  displayUnit,
  formatChannelValue,
  STALE_AFTER_MS,
  withoutStaleValues,
} from '../../hooks/gasdetector/reading';
import type { GasReading } from '../../hooks/gasdetector/types';
import type { RadiacodeMeasurement } from '../../hooks/radiacode/types';
import type { Diary } from '../firebase/firestore';

export type MeasurementDiaryTranslator = ReturnType<
  typeof useTranslations<'measurementDiary'>
>;

function withNote(text: string, note: string | undefined): string {
  return note ? `${text} (${note})` : text;
}

function diaryEntry(name: string, lines: string[], at: number): Diary {
  return {
    type: 'diary',
    art: 'M',
    datum: new Date(at).toISOString(),
    name,
    beschreibung: lines.join('\n'),
  };
}

/**
 * Diary entry with the readings of the gas detector at the time `at`, or `null`
 * if no channel has a current value. A missing or expired value is named as
 * such and never written as 0; its alarm or fault status stays visible.
 */
export function buildGasDiaryEntry(
  reading: GasReading | null,
  deviceName: string,
  at: number,
  t: MeasurementDiaryTranslator,
): Diary | null {
  if (!reading) return null;
  const { channels, deviceError, deviceWarning } = withoutStaleValues(
    reading,
    at,
  );
  if (channels.every((c) => c.value === null)) return null;

  const lines = [
    t('device', { name: deviceName }),
    ...channels.map((c) => {
      const value =
        c.value === null
          ? t('noValue')
          : `${formatChannelValue(c)} ${displayUnit(c.unit)}`;
      return withNote(
        `${channelLabel(c)}: ${value}`,
        channelStateLabels(c).join(' + '),
      );
    }),
  ];
  if (deviceError) lines.push(t('deviceError'));
  if (deviceWarning) lines.push(t('deviceWarning'));
  return diaryEntry(t('gasTitle'), lines, at);
}

/**
 * Diary entry with the readings of the Radiacode at the time `at`, or `null`
 * if the last measurement is missing or too old.
 */
export function buildRadiationDiaryEntry(
  measurement: RadiacodeMeasurement | null,
  deviceName: string,
  at: number,
  t: MeasurementDiaryTranslator,
): Diary | null {
  if (!measurement || at - measurement.timestamp > STALE_AFTER_MS) return null;
  const { dosisleistung, dosisleistungErrPct, dose, durationSec, cps, cpsErrPct } =
    measurement;
  const rate = formatDoseRate(dosisleistung);
  const total = dose === undefined ? null : formatDose(dose);

  return diaryEntry(
    t('radiationTitle'),
    [
      t('device', { name: deviceName }),
      withNote(
        t('doseRate', { value: `${rate.value} ${rate.unit}` }),
        formatRelativeError(dosisleistungErrPct),
      ),
      total
        ? withNote(
            t('totalDose', { value: `${total.value} ${total.unit}` }),
            durationSec === undefined
              ? undefined
              : t('duration', { duration: formatDuration(durationSec) }),
          )
        : t('totalDose', { value: t('noValue') }),
      withNote(
        t('countRate', { value: `${Math.round(cps)} cps` }),
        formatRelativeError(cpsErrPct),
      ),
    ],
    at,
  );
}
