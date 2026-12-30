// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { BlaulichtSmsAlarm } from '../app/blaulicht-sms/actions';
import useCrewAlarmSync from './useCrewAlarmSync';

const alarms = [{ alarmId: 'a1', recipients: [] }] as unknown as BlaulichtSmsAlarm[];

describe('useCrewAlarmSync', () => {
  it('runs the syncs of two widgets one after the other', async () => {
    let finish = () => {};
    const first = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const second = vi.fn(async () => {});
    renderHook(() => {
      useCrewAlarmSync(alarms, first, true);
      useCrewAlarmSync(alarms, second, true);
    });
    await waitFor(() => expect(first).toHaveBeenCalledTimes(1));
    expect(second).not.toHaveBeenCalled();
    finish();
    await waitFor(() => expect(second).toHaveBeenCalledTimes(1));
  });

  it('goes on after a failed sync', async () => {
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    const second = vi.fn(async () => {});
    renderHook(() => {
      useCrewAlarmSync(alarms, async () => Promise.reject(new Error('offline')), true);
      useCrewAlarmSync(alarms, second, true);
    });
    await waitFor(() => expect(second).toHaveBeenCalled());
  });
});
