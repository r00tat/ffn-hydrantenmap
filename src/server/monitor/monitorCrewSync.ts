import 'server-only';

import { MONITOR_LINK_COLLECTION_ID, type MonitorLinkDoc } from '../../common/monitorLink';
import {
  Firecall,
  FIRECALL_COLLECTION_ID,
  firecallAlarmIds,
} from '../../components/firebase/firestore';
import { fetchBlaulichtSmsAlarmsCached } from '../blaulichtsms/alarmCache';
import { loadHiddenRecipients } from '../blaulichtsms/fetchAlarms';
import { syncCrewFromAlarms } from '../crew/syncCrewFromAlarms';
import { firestore } from '../firebase/admin';

/** Form der Tokens aus `generateShareToken`, wie in `monitorSession.ts`. */
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32}$/;

/**
 * Je Einsatz höchstens so oft abgleichen, egal wie viele Monitore ihn zeigen.
 * Kürzer als der schnelle Takt der Monitore (10 s), damit keiner ausgebremst
 * wird; die BlaulichtSMS-Abfrage selbst hält `alarmCache` zusammen.
 */
export const MONITOR_CREW_SYNC_MIN_MS = 5_000;

const lastRun = new Map<string, number>();

interface MonitorLinkState extends MonitorLinkDoc {
  grantedFirecallId?: string | null;
  grantedUntil?: number;
}

/**
 * Übernimmt die Zusagen aus BlaulichtSMS in die Besatzung des Einsatzes, für
 * den der Monitor gerade freigeschaltet ist — damit die Mannschaft am Monitor
 * aktuell bleibt, auch wenn keine Einteilung offen ist
 * (docs/einteilung-vorschlag.md, „Wie oft die Zusagen kommen").
 *
 * Der Token ist der Ausweis; er öffnet nur den Einsatz seiner Gruppe, den
 * auch `openMonitorSessionForToken` freigegeben hat. Fehler werden nur
 * protokolliert — der Monitor fragt ohnehin bald wieder.
 */
export async function syncMonitorCrewForToken(token: unknown, now: number): Promise<void> {
  if (typeof token !== 'string' || !TOKEN_PATTERN.test(token)) return;
  try {
    const link = (
      await firestore.collection(MONITOR_LINK_COLLECTION_ID).doc(token).get()
    ).data() as MonitorLinkState | undefined;
    const firecallId = link?.grantedFirecallId;
    if (!link || link.disabled || !firecallId || (link.grantedUntil ?? 0) <= now) return;

    // Vor jedem weiteren Warten belegen: Ein zweiter Monitor, der gleichzeitig
    // kommt, geht dann leer aus, statt ein zweites Mal abzugleichen.
    if (now - (lastRun.get(firecallId) ?? -Infinity) < MONITOR_CREW_SYNC_MIN_MS) return;
    lastRun.set(firecallId, now);

    const firecall = (
      await firestore.collection(FIRECALL_COLLECTION_ID).doc(firecallId).get()
    ).data() as Firecall | undefined;
    if (!firecall || firecall.deleted || firecall.group !== link.groupId) return;
    const ids = firecallAlarmIds(firecall);
    if (ids.length === 0) return;

    // Die Namensliste räumt Tablets auch ab, wenn BlaulichtSMS den Alarm
    // nicht mehr liefert (nur aktuelle Alarme) — dann ohne neue Zusagen.
    const [allAlarms, hiddenNames] = await Promise.all([
      fetchBlaulichtSmsAlarmsCached(link.groupId),
      loadHiddenRecipients(link.groupId),
    ]);
    const alarms = allAlarms.filter((a) => ids.includes(a.alarmId));
    if (alarms.length === 0 && hiddenNames.length === 0) return;
    await syncCrewFromAlarms(firecallId, alarms, `Monitor ${link.name}`, hiddenNames);
  } catch (err) {
    console.error('monitor crew sync failed', err);
  }
}

/** Nur für Tests. */
export function clearMonitorCrewSync() {
  lastRun.clear();
}
