import { describe, expect, it } from 'vitest';
import {
  parseChannelId,
  parseChannelInfo,
  parseDeviceState,
  parseMeasurementValue,
} from './protocol';

function bytes(hex: string): DataView {
  const parts = hex.split('-').map((h) => parseInt(h, 16));
  return new DataView(new Uint8Array(parts).buffer);
}

/** Little-endian transmission of exponent (sint8) + mantissa (sint24). */
function encode(mantissa: number, exponent: number): DataView {
  const view = new DataView(new ArrayBuffer(4));
  view.setInt32(0, ((exponent & 0xff) << 24) | (mantissa & 0xffffff), true);
  return view;
}

describe('parseMeasurementValue', () => {
  it.each([
    [1234, 0, 1234, 0],
    [1234, -2, 12.34, 2],
    [-123456, -6, -0.123456, 6],
    [0, 0, 0, 0],
    [0, -1, 0, 1],
    [123, 3, 123000, 0],
    [209, -1, 20.9, 1],
  ])('decodes %d*10^%d', (mantissa, exponent, value, decimals) => {
    expect(parseMeasurementValue(encode(mantissa, exponent))).toEqual({
      value,
      decimals,
    });
  });

  it('decodes a captured zero with one decimal', () => {
    expect(parseMeasurementValue(bytes('00-00-00-FF'))).toEqual({
      value: 0,
      decimals: 1,
    });
  });

  it('reports the invalid marker as null, never as a number', () => {
    expect(parseMeasurementValue(bytes('FF-FF-7F-7F')).value).toBeNull();
  });

  it('rejects truncated data', () => {
    expect(() => parseMeasurementValue(bytes('00-00'))).toThrow();
  });
});

describe('parseChannelInfo', () => {
  it('decodes id and the three zero-terminated strings', () => {
    expect(
      parseChannelInfo(
        bytes('00-00-00-00-63-68-34-00-37-34-2D-38-32-2D-38-00-25-55-45-47-00'),
      ),
    ).toEqual({ id: 0, gas: 'ch4', cas: '74-82-8', unit: '%UEG' });
  });

  it('accepts a last string without terminator', () => {
    expect(
      parseChannelInfo(
        bytes('04-00-00-00-48-32-53-00-37-37-38-33-2D-30-36-2D-34-00-70-70-6D'),
      ),
    ).toEqual({ id: 4, gas: 'H2S', cas: '7783-06-4', unit: 'ppm' });
  });
});

describe('ids and device state', () => {
  it('decodes the channel id', () => {
    expect(parseChannelId(bytes('03-00-00-00'))).toBe(3);
  });

  it('separates device error and warning', () => {
    expect(parseDeviceState(bytes('02-00'))).toEqual({
      deviceError: false,
      deviceWarning: true,
    });
    expect(parseDeviceState(bytes('01-00')).deviceError).toBe(true);
  });
});
