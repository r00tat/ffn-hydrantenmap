import { describe, expect, it } from 'vitest';
import { alarmRefreshMs } from './alarmRefresh';

describe('alarmRefreshMs', () => {
  const alarm = '2026-12-16T08:00:00.000Z';
  const at = (minutes: number) => Date.parse(alarm) + minutes * 60_000;

  it('fragt in den ersten 10 Minuten nach dem Alarm alle 10 Sekunden', () => {
    expect(alarmRefreshMs(alarm, at(0))).toBe(10_000);
    expect(alarmRefreshMs(alarm, at(9.9))).toBe(10_000);
  });

  it('danach alle 30 Sekunden', () => {
    expect(alarmRefreshMs(alarm, at(10))).toBe(30_000);
    expect(alarmRefreshMs(alarm, at(120))).toBe(30_000);
  });

  it('nimmt ohne brauchbare Alarmzeit den ruhigen Takt', () => {
    expect(alarmRefreshMs(undefined, at(0))).toBe(30_000);
    expect(alarmRefreshMs('kaputt', at(0))).toBe(30_000);
  });
});
