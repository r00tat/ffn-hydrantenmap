'use client';

import { useEffect } from 'react';
import { syncMonitorCrew } from '../../app/actions/monitorSession';
import { alarmRefreshMs } from '../../common/alarmRefresh';
import { firecallAlarmIds, type Firecall } from '../firebase/firestore';

/**
 * Lässt den Server die Zusagen aus BlaulichtSMS in die Besatzung übernehmen,
 * solange der Monitor einen Einsatz mit Alarm zeigt — in den ersten zehn
 * Minuten nach dem Alarm alle 10 Sekunden, danach alle 30
 * (`alarmRefreshMs`, docs/einteilung-vorschlag.md). Der Monitor selbst darf
 * nicht schreiben; die Mannschaft kommt über seinen Listener herein.
 */
export default function useMonitorCrewSync(
  token: string,
  firecall: Pick<Firecall, 'id' | 'date' | 'blaulichtSmsAlarmId' | 'blaulichtSmsAlarmIds'>,
) {
  const firecallId = firecall.id && firecall.id !== 'unknown' ? firecall.id : undefined;
  const hasAlarm = firecallAlarmIds(firecall as Firecall).length > 0;
  const alarmTime = firecall.date;

  useEffect(() => {
    if (!firecallId || !hasAlarm) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    const run = () => {
      void syncMonitorCrew(token).catch((err) =>
        console.warn('monitor crew sync failed', err),
      );
      if (!cancelled) timer = setTimeout(run, alarmRefreshMs(alarmTime, Date.now()));
    };
    run();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [token, firecallId, hasAlarm, alarmTime]);
}
