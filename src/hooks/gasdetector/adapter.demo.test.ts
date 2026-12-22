// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDemoGasDetectorAdapter } from './adapter.demo';
import {
  DEMO_DEVICE,
  DEMO_PRESETS,
  DemoState,
  demoReading,
  getDemoState,
  restoreDemo,
  updateDemo,
} from './demoDevice';
import { alarmLevel } from './reading';
import { GasReading } from './types';

const url = (path: string) => window.history.replaceState(null, '', path);

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_FIRESTORE_DB', 'ffndev');
  updateDemo({ enabled: false, inRange: true, values: DEMO_PRESETS.calm });
  window.sessionStorage.clear();
  url('/');
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe('switching the simulation', () => {
  it('follows the URL and is remembered for the tab', () => {
    restoreDemo();
    expect(getDemoState().enabled).toBe(false);
    url('/?gasDemo=1');
    restoreDemo();
    url('/map');
    restoreDemo();
    expect(getDemoState().enabled).toBe(true);
    expect(window.sessionStorage.getItem('gasDemo')).toBe('1');
    url('/?gasDemo=0');
    restoreDemo();
    expect(getDemoState().enabled).toBe(false);
  });

  it('is never on in production', () => {
    vi.stubEnv('NEXT_PUBLIC_FIRESTORE_DB', '');
    window.sessionStorage.setItem('gasDemo', '1');
    url('/?gasDemo=1');
    restoreDemo();
    updateDemo({ enabled: true });
    expect(getDemoState().enabled).toBe(false);
  });
});

describe('demoReading', () => {
  const levels = (values: DemoState['values']) =>
    demoReading({ ...getDemoState(), values }, 0).channels.map(alarmLevel);

  it('derives the alarms from the values', () => {
    expect(levels(DEMO_PRESETS.calm)).toEqual(['none', 'none', 'none', 'none']);
    expect(levels(DEMO_PRESETS.methane)).toEqual(['warning', 'none', 'none', 'none']);
    expect(levels(DEMO_PRESETS.fire)).toEqual(['none', 'alarm', 'alarm', 'none']);
  });

  it('keeps a missing value apart from 0', () => {
    const values = { ...DEMO_PRESETS.calm, h2s: null };
    const { channels } = demoReading({ ...getDemoState(), values }, 0);
    expect(channels.map((c) => c.value)).toEqual([0, 20.9, 0, null]);
  });
});

describe('createDemoGasDetectorAdapter', () => {
  it('reports the controlled values, loses the connection and stops', async () => {
    vi.useFakeTimers();
    const adapter = createDemoGasDetectorAdapter();
    const statuses: string[] = [];
    const readings: GasReading[] = [];
    adapter.subscribe({
      onStatus: (s) => statuses.push(s),
      onReading: (r) => readings.push(r),
    });
    await adapter.connect(DEMO_DEVICE);
    vi.advanceTimersByTime(1_000);
    updateDemo({ values: { ...DEMO_PRESETS.calm, ch4: 45 } });
    vi.advanceTimersByTime(500);
    expect(readings.at(-1)?.channels[0].value).toBe(45);

    updateDemo({ inRange: false });
    vi.advanceTimersByTime(1_000);
    updateDemo({ inRange: true });
    vi.advanceTimersByTime(500);
    expect(statuses).toEqual(['connecting', 'connected', 'reconnecting', 'connected']);

    await adapter.disconnect();
    const count = readings.length;
    vi.advanceTimersByTime(5_000);
    expect(readings).toHaveLength(count);
    expect(statuses.at(-1)).toBe('idle');
  });
});
