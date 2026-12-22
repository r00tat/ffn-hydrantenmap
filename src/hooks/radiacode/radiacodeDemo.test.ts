// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SpectrumSnapshot } from './protocol';
import {
  createRadiacodeDemoClient,
  demoSpectrumShape,
  radiacodeDemo,
} from './radiacodeDemo';
import { RadiacodeMeasurement } from './types';

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv('NEXT_PUBLIC_FIRESTORE_DB', 'ffndev');
  radiacodeDemo.update({ ...radiacodeDemo.getInitial(), enabled: true });
});
afterEach(() => {
  radiacodeDemo.update({ enabled: false });
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe('demoSpectrumShape', () => {
  it('has the peak of Cs-137 at 662 keV', () => {
    const shape = demoSpectrumShape('Cs-137');
    const peak = shape.slice(180, 260).reduce(
      (best, v, i, all) => (v > all[best] ? i : best), 0,
    );
    expect((peak + 180) * 3).toBeGreaterThan(640);
    expect((peak + 180) * 3).toBeLessThan(680);
    expect(shape.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
  });
});

describe('createRadiacodeDemoClient', () => {
  it('reports the controlled dose rate and accumulates dose and spectrum', () => {
    radiacodeDemo.update({ doseRate: 36, source: 'Cs-137' });
    const client = createRadiacodeDemoClient();
    const seen: RadiacodeMeasurement[] = [];
    const spectra: SpectrumSnapshot[] = [];
    client.startPolling((m) => seen.push(m), 500);
    client.startSpectrumPolling((s) => spectra.push(s));
    vi.advanceTimersByTime(100_000);
    const last = seen.at(-1)!;
    expect(last.dosisleistung).toBeGreaterThan(34);
    expect(last.dosisleistung).toBeLessThan(38);
    expect(last.dose).toBeCloseTo(1, 2);
    expect(spectra.at(-1)!.durationSec).toBe(100);
    expect(spectra.at(-1)!.counts).toHaveLength(1024);
    void client.disconnect();
    const count = seen.length;
    vi.advanceTimersByTime(5_000);
    expect(seen).toHaveLength(count);
  });

  it('stops reporting while out of range and reports the reconnect', () => {
    const client = createRadiacodeDemoClient();
    const events: string[] = [];
    let count = 0;
    client.onSessionEvent((e) => events.push(e));
    client.startPolling(() => count++, 500);
    vi.advanceTimersByTime(1_000);
    radiacodeDemo.update({ inRange: false });
    vi.advanceTimersByTime(2_000);
    expect(count).toBe(2);
    radiacodeDemo.update({ inRange: true });
    vi.advanceTimersByTime(500);
    expect(count).toBe(3);
    expect(events).toEqual(['reconnecting', 'reconnected']);
    void client.disconnect();
  });
});
