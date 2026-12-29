import type { useTranslations } from 'next-intl';
import { formatDecimal } from '../../common/coordinates';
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
import type { Diary, FirecallItem } from '../firebase/firestore';

export type MeasurementDiaryTranslator = ReturnType<
  typeof useTranslations<'measurementDiary'>
>;

/**
 * A fix older than this is not where the measurement was taken: 15 s is 20 m on
 * foot. Same limit as for the readings and for the points that the iOS app and
 * the watch record.
 */
export const MAX_POSITION_AGE_MS = 15_000;

/**
 * Adds the device position as the measuring location. Without a current fix
 * the entry stays as it is; the user can type the location.
 */
export function withMeasuringPosition(
  entry: Diary,
  location: GeolocationPosition | undefined,
  at: number,
  t: MeasurementDiaryTranslator,
): Diary {
  if (!location || Math.abs(at - location.timestamp) > MAX_POSITION_AGE_MS) {
    return entry;
  }
  const { latitude: lat, longitude: lng, accuracy } = location.coords;
  const line = t('position', {
    position: withNote(
      formatDecimal(lat, lng),
      Number.isFinite(accuracy) ? `± ${Math.round(accuracy)} m` : undefined,
    ),
  });
  return { ...entry, lat, lng, beschreibung: `${entry.beschreibung}\n${line}` };
}

/**
 * The item dialog gives every entry coordinates, by default those of the fire
 * station, and does not show them for a diary entry. Keeps them only if they
 * were measured and the text still names them.
 */
export function keepMeasuredPosition(
  saved: FirecallItem,
  entry: Diary,
): FirecallItem {
  const { lat, lng, ...rest } = saved;
  return entry.lat !== undefined &&
    entry.lng !== undefined &&
    saved.beschreibung?.includes(formatDecimal(entry.lat, entry.lng))
    ? { ...rest, lat: entry.lat, lng: entry.lng }
    : rest;
}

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
