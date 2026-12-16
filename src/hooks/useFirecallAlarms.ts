'use client';

import { useEffect, useRef, useState } from 'react';
import {
  BlaulichtSmsAlarm,
  getBlaulichtSmsAlarmById,
} from '../app/blaulicht-sms/actions';
import { Firecall, firecallAlarmIds } from '../components/firebase/firestore';

/**
 * Die BlaulichtSMS-Alarme eines Einsatzes. `undefined` solange geladen wird
 * oder der Einsatz keinen Alarm hat — wie in der Einsatzübersicht
 * (`EinsatzDetails`), aus der die Logik stammt.
 *
 * Mit `refreshMs` werden die Alarme in diesem Abstand neu geladen, damit
 * spätere Zusagen erscheinen (Einteilung am Tablet). Als Funktion bestimmt sie
 * den Abstand vor jedem Nachladen neu — etwa kurz nach dem Alarm öfter
 * (`alarmRefreshMs`). Scheitert ein Nachladen oder fehlt ein Alarm dabei,
 * bleibt der zuletzt geladene Stand stehen.
 */
export default function useFirecallAlarms(
  firecall: Firecall | undefined,
  { refreshMs }: { refreshMs?: number | ((now: number) => number) } = {},
): BlaulichtSmsAlarm[] | undefined {
  // Über eine Ref, damit eine neue Funktion je Render den Takt nicht neu startet.
  const refreshRef = useRef(refreshMs);
  useEffect(() => {
    refreshRef.current = refreshMs;
  });
  const refreshes = refreshMs !== undefined;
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
    const currentKey = `${group}|${alarmIdsKey}`;
    const ids = alarmIdsKey.split(',');

    const load = (refresh: boolean) =>
      Promise.all(ids.map((id) => getBlaulichtSmsAlarmById(group, id)))
        .then((results) => {
          if (cancelled) return;
          setLoaded((prev) => {
            const previous = prev?.key === currentKey ? prev.alarms : [];
            const alarms = results
              .map(
                (a, i) =>
                  a ??
                  (refresh
                    ? previous.find((p) => p.alarmId === ids[i]) ?? null
                    : null),
              )
              .filter((a): a is BlaulichtSmsAlarm => a !== null);
            return { key: currentKey, alarms };
          });
        })
        .catch((err) => {
          console.error('Failed to load BlaulichtSMS alarms:', err);
          if (cancelled || refresh) return;
          setLoaded({ key: currentKey, alarms: [] });
        });

    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      const refresh = refreshRef.current;
      const delay = typeof refresh === 'function' ? refresh(Date.now()) : refresh;
      if (!delay || cancelled) return;
      timer = setTimeout(() => {
        void load(true);
        schedule();
      }, delay);
    };
    void load(false);
    if (refreshes) schedule();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [alarmIdsKey, group, refreshes]);

  if (!alarmIdsKey || !group || loaded?.key !== key) return undefined;
  return loaded.alarms;
}
