// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Firecall } from '../components/firebase/firestore';

const { getAlarm } = vi.hoisted(() => ({ getAlarm: vi.fn() }));

vi.mock('../app/blaulicht-sms/actions', () => ({
  getBlaulichtSmsAlarmById: getAlarm,
}));

const { default: useFirecallAlarms } = await import('./useFirecallAlarms');

const firecall = {
  id: 'fc1',
  name: 'Brand',
  group: 'ffnd',
  blaulichtSmsAlarmId: 'a1',
} as Firecall;

const alarmWith = (yes: string[]) => ({
  alarmId: 'a1',
  recipients: yes.map((id) => ({ id, name: id, participation: 'yes' })),
});

beforeEach(() => {
  vi.useFakeTimers();
  getAlarm.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useFirecallAlarms', () => {
  it('lädt ohne Intervall nur einmal', async () => {
    getAlarm.mockResolvedValue(alarmWith(['r1']));
    const { result } = renderHook(() => useFirecallAlarms(firecall));
    await act(async () => {});
    expect(result.current?.[0].recipients).toHaveLength(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(getAlarm).toHaveBeenCalledTimes(1);
  });

  it('lädt mit Intervall nach und behält bis dahin den alten Stand', async () => {
    getAlarm.mockResolvedValueOnce(alarmWith(['r1']));
    const { result } = renderHook(() =>
      useFirecallAlarms(firecall, { refreshMs: 30_000 }),
    );
    await act(async () => {});
    expect(result.current?.[0].recipients).toHaveLength(1);

    getAlarm.mockResolvedValueOnce(alarmWith(['r1', 'r2']));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(getAlarm).toHaveBeenCalledTimes(2);
    expect(result.current?.[0].recipients).toHaveLength(2);
  });

  it('behält beim Nachladen den alten Stand, wenn der Abruf scheitert', async () => {
    getAlarm.mockResolvedValueOnce(alarmWith(['r1']));
    const { result } = renderHook(() =>
      useFirecallAlarms(firecall, { refreshMs: 30_000 }),
    );
    await act(async () => {});
    getAlarm.mockRejectedValueOnce(new Error('offline'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(result.current?.[0].recipients).toHaveLength(1);
  });

  it('bestimmt den Abstand mit einer Funktion vor jedem Nachladen neu', async () => {
    getAlarm.mockResolvedValue(alarmWith(['r1']));
    let delay = 10_000;
    renderHook(() => useFirecallAlarms(firecall, { refreshMs: () => delay }));
    await act(async () => {});
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(getAlarm).toHaveBeenCalledTimes(2);
    delay = 30_000;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(getAlarm).toHaveBeenCalledTimes(3);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(getAlarm).toHaveBeenCalledTimes(3);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000);
    });
    expect(getAlarm).toHaveBeenCalledTimes(4);
  });
});
