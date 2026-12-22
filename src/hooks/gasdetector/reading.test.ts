import { describe, expect, it } from 'vitest';
import {
  alarmLevel,
  channelFieldKeys,
  createGasLayer,
  formatChannelValue,
  gasMarker,
  mergeGasSchema,
  statusText,
  withoutStaleValues,
} from './reading';
import { GasChannelReading, GasReading } from './types';

const T = 1_000_000;

export function channel(
  partial: Partial<GasChannelReading> = {},
): GasChannelReading {
  return {
    id: 0,
    gas: 'CO',
    cas: '630-08-0',
    unit: 'ppm',
    value: 5,
    decimals: 0,
    state: 0,
    updatedAt: T,
    ...partial,
  };
}

function reading(...channels: GasChannelReading[]): GasReading {
  return { timestamp: T, channels, deviceError: false, deviceWarning: false };
}

const ch4 = channel({ id: 1, gas: 'ch4', unit: '%UEG', value: 12, decimals: 0 });
const o2 = channel({ id: 2, gas: 'O2', unit: 'Vol%', value: 20.9, decimals: 1 });

describe('channelFieldKeys', () => {
  it('combines gas and unit so a unit change never mixes numbers', () => {
    expect(channelFieldKeys([channel(), ch4, o2])).toEqual([
      'co_ppm',
      'ch4_ueg',
      'o2_vol',
    ]);
    expect(channelFieldKeys([{ ...ch4, unit: 'Vol%' }])).toEqual(['ch4_vol']);
  });

  it('treats the language variants of the explosion limit alike', () => {
    expect(channelFieldKeys([{ ...ch4, unit: '%LEL' }])).toEqual(['ch4_ueg']);
  });

  it('keeps two sensors of the same gas apart', () => {
    expect(channelFieldKeys([channel(), channel({ id: 7 })])).toEqual([
      'co_ppm',
      'co_ppm_7',
    ]);
  });

  it('falls back to the channel number without a gas name', () => {
    expect(channelFieldKeys([channel({ id: 3, gas: '' })])).toEqual(['ch3_ppm']);
  });
});

describe('status', () => {
  it('grades alarms', () => {
    expect(alarmLevel(channel())).toBe('none');
    expect(alarmLevel(channel({ state: 0x0002 }))).toBe('warning');
    expect(alarmLevel(channel({ state: 0x0008 }))).toBe('alarm');
    expect(alarmLevel(channel({ state: 0x0040 }))).toBe('alarm');
    expect(alarmLevel(channel({ state: 0x0100 }))).toBe('alarm');
  });

  it('names alarms and missing values', () => {
    expect(statusText(reading(channel(), o2))).toBe('OK');
    expect(
      statusText(
        reading(
          channel({ state: 0x000a }),
          { ...ch4, value: null, state: 0x0100 },
        ),
      ),
    ).toBe('CO: A1 + A2, CH4: Kanalfehler + kein Messwert');
  });

  it('mentions device errors', () => {
    expect(statusText({ ...reading(o2), deviceError: true })).toBe(
      'Gerätefehler',
    );
  });
});

describe('formatting and staleness', () => {
  it('keeps the decimals of the display', () => {
    expect(formatChannelValue({ ...o2, value: 21 })).toBe('21.0');
    expect(formatChannelValue({ ...o2, value: null })).toBe('—');
  });

  it('drops values that were not confirmed recently', () => {
    const r = withoutStaleValues(reading(channel({ updatedAt: T - 16_000 }), o2), T);
    expect(r.channels[0].value).toBeNull();
    expect(r.channels[1].value).toBe(20.9);
  });
});

describe('gasMarker', () => {
  const pos = { lat: 47.9, lng: 16.8 };

  it('writes one field per gas', () => {
    expect(gasMarker(reading(channel(), o2), pos, 'layer', 'X-am 2800')).toEqual({
      type: 'marker',
      name: 'CO 5 ppm | O2 20.9 Vol%',
      layer: 'layer',
      lat: 47.9,
      lng: 16.8,
      fieldData: {
        co_ppm: 5,
        o2_vol: 20.9,
        status: 'OK',
        device: 'X-am 2800',
      },
    });
  });

  it('omits invalid values instead of writing zero', () => {
    const marker = gasMarker(
      reading({ ...ch4, value: null }),
      pos,
      'layer',
      'X-am',
    );
    expect(marker.name).toBe('Kein Messwert');
    expect(marker.fieldData).toEqual({
      status: 'CH4: kein Messwert',
      device: 'X-am',
    });
  });
});

describe('layer schema', () => {
  it('uses a combustible or toxic gas for the heatmap, not oxygen', () => {
    const layer = createGasLayer('Gas', [o2, ch4, channel()]);
    expect(layer.layerType).toBe('gas');
    expect(layer.showLabels).toBe('false');
    expect(layer.heatmapConfig?.activeKey).toBe('ch4_ueg');
    expect(layer.dataSchema?.map((f) => f.key)).toEqual([
      'o2_vol',
      'ch4_ueg',
      'co_ppm',
      'status',
      'device',
    ]);
  });

  it('interpolates between the measuring points with IDW', () => {
    expect(createGasLayer('Gas', [ch4]).heatmapConfig).toMatchObject({
      enabled: true,
      visualizationMode: 'interpolation',
      interpolationAlgorithm: 'idw',
    });
  });

  it('adds only missing fields and reports no change as null', () => {
    const layer = createGasLayer('Gas', [o2]);
    const merged = mergeGasSchema(layer.dataSchema, [o2, channel()]);
    expect(merged?.map((f) => f.key)).toEqual([
      'o2_vol',
      'status',
      'device',
      'co_ppm',
    ]);
    expect(mergeGasSchema(merged!, [o2])).toBeNull();
  });
});
