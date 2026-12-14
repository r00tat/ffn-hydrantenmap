'use client';

import { useEffect, useState } from 'react';
import {
  BlaulichtSmsAlarm,
  getBlaulichtSmsAlarmById,
} from '../app/blaulicht-sms/actions';
import { Firecall, firecallAlarmIds } from '../components/firebase/firestore';

/**
 * Die BlaulichtSMS-Alarme eines Einsatzes. `undefined` solange geladen wird
 * oder der Einsatz keinen Alarm hat — wie in der Einsatzübersicht
 * (`EinsatzDetails`), aus der die Logik stammt.
 */
export default function useFirecallAlarms(
  firecall: Firecall | undefined,
): BlaulichtSmsAlarm[] | undefined {
  // Ergebnis samt Schlüssel, damit ein Wechsel des Einsatzes nicht kurz die
  // Alarme des vorigen zeigt.
  const [loaded, setLoaded] = useState<{
    key: string;
    alarms: BlaulichtSmsAlarm[];
  }>();
  const alarmIdsKey = firecall ? firecallAlarmIds(firecall).join(',') : '';
  const group = firecall?.group;
  const key = `${group ?? ''}|${alarmIdsKey}`;

  useEffect(() => {
    let cancelled = false;
    if (!alarmIdsKey || !group) return;
    const setAlarms = (alarms: BlaulichtSmsAlarm[]) =>
      setLoaded({ key: `${group}|${alarmIdsKey}`, alarms });
    Promise.all(
      alarmIdsKey.split(',').map((id) => getBlaulichtSmsAlarmById(group, id)),
    )
      .then((results) => {
        if (!cancelled) {
          setAlarms(results.filter((a): a is BlaulichtSmsAlarm => a !== null));
        }
      })
      .catch((err) => {
        console.error('Failed to load BlaulichtSMS alarms:', err);
        if (!cancelled) setAlarms([]);
      });
    return () => {
      cancelled = true;
    };
  }, [alarmIdsKey, group]);

  if (!alarmIdsKey || !group || loaded?.key !== key) return undefined;
  return loaded.alarms;
}
