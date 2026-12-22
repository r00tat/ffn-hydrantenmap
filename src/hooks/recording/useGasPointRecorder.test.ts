// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GasReading } from '../gasdetector/types';
import {
  useGasPointRecorder,
  UseGasPointRecorderParams,
} from './useGasPointRecorder';

const nativeAvailable = vi.hoisted(() => vi.fn(() => false));
vi.mock('../gasdetector/plugin', () => ({
  isGasDetectorPluginAvailable: nativeAvailable,
}));

function reading(value: number | null, state = 0): GasReading {
  return {
    timestamp: Date.now(),
    deviceError: false,
    deviceWarning: false,
    channels: [
      {
        id: 0,
        gas: 'CO',
        cas: '',
        unit: 'ppm',
        value,
        decimals: 0,
        state,
        updatedAt: Date.now(),
      },
    ],
  };
}

function setup(partial: Partial<UseGasPointRecorderParams> = {}) {
  const addItem = vi.fn(async () => ({ id: 'x' }));
  const base: UseGasPointRecorderParams = {
    active: true,
    layerId: 'layer',
    sampleRate: 'normal',
    deviceLabel: 'X-am',
    reading: reading(1),
    position: { lat: 47.9, lng: 16.8 },
    addItem,
    ...partial,
  };
  const hook = renderHook((p: UseGasPointRecorderParams) => useGasPointRecorder(p), {
    initialProps: base,
  });
  return {
    addItem,
    update: (p: Partial<UseGasPointRecorderParams>) =>
      hook.rerender({ ...base, ...p }),
  };
}

describe('useGasPointRecorder', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    nativeAvailable.mockReturnValue(false);
  });
  afterEach(() => vi.useRealTimers());

  it('writes the first point at once and then waits for the interval', () => {
    const { addItem, update } = setup();
    expect(addItem).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(3_000);
    update({ reading: reading(2) });
    expect(addItem).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(12_000);
    update({ reading: reading(3) });
    expect(addItem).toHaveBeenCalledTimes(2);
  });

  it('writes immediately when an alarm starts', () => {
    const { addItem, update } = setup();
    vi.advanceTimersByTime(1_500);
    update({ reading: reading(40, 0x0002) });
    expect(addItem).toHaveBeenLastCalledWith(
      expect.objectContaining({
        fieldData: { co_ppm: 40, status: 'CO: A1', device: 'X-am' },
      }),
    );
  });

  it('adds the current weather to the point', () => {
    const { addItem } = setup({
      weather: {
        time: Date.now(),
        source: 'TEST (1 km)',
        temperature: 8.1,
        humidity: null,
        windSpeed: 3,
        windGust: null,
        windDirection: 333,
      },
    });
    expect(addItem).toHaveBeenCalledWith(
      expect.objectContaining({
        fieldData: expect.objectContaining({
          co_ppm: 1,
          wetter_temperatur: 8.1,
          wetter_windrichtung: 333,
        }),
      }),
    );
  });

  it('leaves writing to the Android service when it is available', () => {
    nativeAvailable.mockReturnValue(true);
    expect(setup().addItem).not.toHaveBeenCalled();
  });

  it('needs a position', () => {
    expect(setup({ position: null }).addItem).not.toHaveBeenCalled();
  });
});
