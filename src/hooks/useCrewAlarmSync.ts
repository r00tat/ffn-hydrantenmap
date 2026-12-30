'use client';

import { useEffect, useRef } from 'react';
import type { BlaulichtSmsAlarm } from '../app/blaulicht-sms/actions';
import { confirmedRecipientsKey } from '../common/crewMerge';

/**
 * One sync after the other: two widgets on the dashboard start at the same time
 * and would both find a person missing. The second one reads what the first wrote.
 */
let queue: Promise<void> = Promise.resolve();

/**
 * Takes the BlaulichtSMS confirmations over into the crew. Once per state of
 * the alarms, and again when a reload brings a new confirmation: running it on
 * every render would create entries twice.
 *
 * Shared by the crew board, the vehicle assignment and their widgets.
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
    queue = queue
      .then(() => syncFromAlarms(alarms, hiddenNames))
      .catch((err) => console.error('Failed to sync the crew with the alarms:', err));
  }, [alarms, alarmKey, canWrite, syncFromAlarms, hiddenNames]);
}
