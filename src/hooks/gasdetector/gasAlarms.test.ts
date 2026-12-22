import { describe, expect, it } from 'vitest';
import {
  CLEAR_AFTER_MS,
  GasAlarms,
  restartClearing,
  updateGasAlarms,
} from './gasAlarms';
import { GasReading } from './types';

const A1 = 0x0001;
const A2 = 0x0004;
const FAULT = 0x0100;

const reading = (state: number, value: number | null = 10, timestamp = 0): GasReading => ({
  timestamp,
  deviceError: false,
  deviceWarning: false,
  channels: [
    { id: 1, gas: 'CO', cas: '', unit: 'ppm', value, decimals: 0, state, updatedAt: 0 },
  ],
});

/** Feeds the steps one after the other and returns all events. */
function run(steps: [now: number, state: number, value?: number | null][]) {
  let alarms: GasAlarms = {};
  const events = steps.flatMap(([now, state, value]) => {
    const result = updateGasAlarms(alarms, reading(state, value, now), now);
    alarms = result.alarms;
    return result.events.map((e) => `${e.kind} ${e.labels.join('+')} @${e.at}`);
  });
  return { alarms, events };
}

describe('updateGasAlarms', () => {
  it('reports each stage once', () => {
    expect(run([[0, 0], [1, A1], [2, A1], [3, A2], [4, A1], [5, A2]]).events).toEqual([
      'raised A1 @1',
      'raised A2 @3',
    ]);
  });

  it('gives the all-clear after a quiet period, dated to its start', () => {
    const { alarms, events } = run([[0, A1], [100, 0], [100 + CLEAR_AFTER_MS, 0]]);
    expect(events).toEqual(['raised A1 @0', 'cleared A1 @100']);
    expect(alarms).toEqual({});
  });

  it('starts waiting again when the alarm returns', () => {
    const { events } = run([[0, A1], [100, 0], [5_000, A1], [6_000, 0], [100 + CLEAR_AFTER_MS, 0]]);
    expect(events).toEqual(['raised A1 @0']);
  });

  it('does not take a missing value for an all-clear', () => {
    const { alarms, events } = run([[0, A2], [100, 0, null], [60_000, 0, null], [60_001, 0]]);
    expect(events).toEqual(['raised A2 @0']);
    expect(alarms[1].severe).toBe(true);
  });

  it('does not count a gap in the observation towards the all-clear', () => {
    const { alarms } = run([[0, A1], [100, 0]]);
    const after = updateGasAlarms(restartClearing(alarms), reading(0, 1, 60_000), 60_000);
    expect(after.events).toEqual([]);
    expect(after.alarms[1].clearSince).toBe(60_000);
  });

  it('ignores sensor faults', () => {
    expect(run([[0, FAULT, null]]).events).toEqual([]);
  });

  it('reports again after an all-clear', () => {
    expect(
      run([[0, A1], [1, 0], [1 + CLEAR_AFTER_MS, 0], [20_000, A1]]).events,
    ).toEqual(['raised A1 @0', 'cleared A1 @1', 'raised A1 @20000']);
  });
});
