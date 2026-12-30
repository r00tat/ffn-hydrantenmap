'use client';

import { useEffect, useRef } from 'react';
import type { BlaulichtSmsAlarm } from '../app/blaulicht-sms/actions';
import { confirmedRecipientsKey } from '../common/crewMerge';

/**
 * Takes the BlaulichtSMS confirmations over into the crew. Once per state of
 * the alarms, and again when a reload brings a new confirmation: running it on
 * every render would create entries twice.
 *
 * Shared by the crew board, the vehicle assignment and the crew widget.
 */
export default function useCrewAlarmSync(
  alarms: BlaulichtSmsAlarm[] | null | undefined,
  syncFromAlarms: (
    alarms: BlaulichtSmsAlarm[],
    hiddenNames?: readonly string[],
  ) => Promise<void>,
  canWrite: boolean,
  hiddenNames?: readonly string[],
): void {
  const alarmKey = `${(alarms ?? [])
    .map((a) => a.alarmId)
    .sort()
    .join(',')}|${confirmedRecipientsKey(alarms)}`;
  const syncedKey = useRef<string | null>(null);
  useEffect(() => {
    if (!canWrite || !alarms?.length || syncedKey.current === alarmKey) return;
    syncedKey.current = alarmKey;
    void syncFromAlarms(alarms, hiddenNames);
  }, [alarms, alarmKey, canWrite, syncFromAlarms, hiddenNames]);
}
