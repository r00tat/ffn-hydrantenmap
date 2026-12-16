// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { syncMonitorCrew } = vi.hoisted(() => ({
  syncMonitorCrew: vi.fn(async (_token: string) => {}),
}));
vi.mock('../../app/actions/monitorSession', () => ({ syncMonitorCrew }));

import useMonitorCrewSync from './useMonitorCrewSync';

const ALARM = Date.parse('2026-12-16T08:00:00.000Z');

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(ALARM);
  syncMonitorCrew.mockClear();
});
afterEach(() => vi.useRealTimers());

describe('useMonitorCrewSync', () => {
  it('gleicht sofort ab, in den ersten 10 Minuten alle 10 s, danach alle 30 s', async () => {
    renderHook(() =>
      useMonitorCrewSync('tok', { id: 'fc1', date: new Date(ALARM).toISOString(), blaulichtSmsAlarmIds: ['a1'] }),
    );
    expect(syncMonitorCrew).toHaveBeenCalledTimes(1);
    await act(async () => vi.advanceTimersByTimeAsync(10_000));
    expect(syncMonitorCrew).toHaveBeenCalledTimes(2);

    await act(async () => vi.advanceTimersByTimeAsync(10 * 60_000));
    const calls = syncMonitorCrew.mock.calls.length;
    await act(async () => vi.advanceTimersByTimeAsync(10_000));
    expect(syncMonitorCrew).toHaveBeenCalledTimes(calls);
    await act(async () => vi.advanceTimersByTimeAsync(20_000));
    expect(syncMonitorCrew).toHaveBeenCalledTimes(calls + 1);
  });

  it('fragt ohne Einsatz oder ohne Alarm nicht', async () => {
    renderHook(() => useMonitorCrewSync('tok', { id: 'unknown' }));
    renderHook(() => useMonitorCrewSync('tok', { id: 'fc1', date: new Date(ALARM).toISOString() }));
    await act(async () => vi.advanceTimersByTimeAsync(60_000));
    expect(syncMonitorCrew).not.toHaveBeenCalled();
  });
});
