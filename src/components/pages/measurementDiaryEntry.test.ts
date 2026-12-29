import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import deMessages from '../../../messages/de.json';
import type { GasChannelReading, GasReading } from '../../hooks/gasdetector/types';
import type { RadiacodeMeasurement } from '../../hooks/radiacode/types';
import {
  buildGasDiaryEntry,
  buildRadiationDiaryEntry,
  type MeasurementDiaryTranslator,
} from './measurementDiaryEntry';

const t = createTranslator({
  locale: 'de',
  messages: deMessages,
  namespace: 'measurementDiary',
}) as MeasurementDiaryTranslator;

const AT = Date.UTC(2026, 11, 1, 10, 0, 0);

const channel = (partial: Partial<GasChannelReading>): GasChannelReading => ({
  id: 0,
  gas: 'CO',
  cas: '',
  unit: 'ppm',
  value: 12,
  decimals: 0,
  state: 0,
  updatedAt: AT,
  ...partial,
});
const gas = (
  channels: GasChannelReading[],
  partial: Partial<GasReading> = {},
): GasReading => ({
  timestamp: AT,
  deviceError: false,
  deviceWarning: false,
  channels,
  ...partial,
});

describe('buildGasDiaryEntry', () => {
  it('lists every channel with value, unit and status', () => {
    const entry = buildGasDiaryEntry(
      gas([
        channel({ value: 120, state: 0x08 }),
        channel({ id: 1, gas: 'o2', unit: 'Vol%', value: 20.9, decimals: 1 }),
        channel({ id: 2, gas: 'ch4', unit: '%UEG', value: null, state: 0x100 }),
      ]),
      'X-am 2800',
      AT,
      t,
    );
    expect(entry).toEqual({
      type: 'diary',
      art: 'M',
      datum: '2026-12-01T10:00:00.000Z',
      name: 'Gasmessung',
      beschreibung: [
        'Gerät: X-am 2800',
        'CO: 120 ppm (A2)',
        'O2: 20.9 Vol%',
        'CH4: kein Messwert (Kanalfehler)',
      ].join('\n'),
    });
  });

  it('writes no value instead of an expired one, but keeps a measured 0', () => {
    const entry = buildGasDiaryEntry(
      gas([
        channel({ value: 7, updatedAt: AT - 15_001 }),
        channel({ id: 1, gas: 'H2S', value: 0, updatedAt: AT - 15_000 }),
      ]),
      'X-am',
      AT,
      t,
    );
    expect(entry?.beschreibung).toBe(
      'Gerät: X-am\nCO: kein Messwert\nH2S: 0 ppm',
    );
  });

  it('mentions device error and warning', () => {
    const entry = buildGasDiaryEntry(
      gas([channel({})], { deviceError: true, deviceWarning: true }),
      'X-am',
      AT,
      t,
    );
    expect(entry?.beschreibung).toMatch(/Gerätefehler.*\n.*Gerätewarnung/);
  });

  it('returns nothing without a current value', () => {
    expect(buildGasDiaryEntry(null, 'X-am', AT, t)).toBeNull();
    expect(buildGasDiaryEntry(gas([]), 'X-am', AT, t)).toBeNull();
    expect(
      buildGasDiaryEntry(gas([channel({ value: null })]), 'X-am', AT, t),
    ).toBeNull();
  });
});

describe('buildRadiationDiaryEntry', () => {
  const measurement: RadiacodeMeasurement = {
    dosisleistung: 0.254,
    dosisleistungErrPct: 5,
    cps: 7.4,
    cpsErrPct: 12.34,
    dose: 1456,
    durationSec: 3725,
    timestamp: AT,
  };

  it('formats the values like the page', () => {
    expect(
      buildRadiationDiaryEntry(measurement, 'RC-103 (SN1)', AT, t),
    ).toEqual({
      type: 'diary',
      art: 'M',
      datum: '2026-12-01T10:00:00.000Z',
      name: 'Strahlenmessung',
      beschreibung: [
        'Gerät: RC-103 (SN1)',
        'Dosisleistung: 0.25 µSv/h (± 5.0 %)',
        'Gesamtdosis (akkumuliert): 1.46 mSv (über 1:02:05)',
        'Zählrate: 7 cps (± 12.3 %)',
      ].join('\n'),
    });
  });

  it('writes no value for a dose the device has not sent yet', () => {
    const entry = buildRadiationDiaryEntry(
      { dosisleistung: 0.1, cps: 3, timestamp: AT },
      'RC-103',
      AT,
      t,
    );
    expect(entry?.beschreibung).toBe(
      'Gerät: RC-103\nDosisleistung: 0.10 µSv/h\nGesamtdosis (akkumuliert): kein Messwert\nZählrate: 3 cps',
    );
  });

  it('returns nothing without a current measurement', () => {
    expect(buildRadiationDiaryEntry(null, 'RC-103', AT, t)).toBeNull();
    expect(
      buildRadiationDiaryEntry(
        { ...measurement, timestamp: AT - 15_001 },
        'RC-103',
        AT,
        t,
      ),
    ).toBeNull();
  });
});
