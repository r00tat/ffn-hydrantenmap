import 'server-only';

import type { BlaulichtSmsAlarm } from '../../common/blaulichtsms';
import { fetchBlaulichtSmsAlarms } from './fetchAlarms';

/**
 * Zwischenspeicher der BlaulichtSMS-Alarme je Gruppe, damit viele offene
 * Monitore und Tablets die Abfragen nicht vervielfachen
 * (docs/einteilung-vorschlag.md, „Wie oft die Zusagen kommen").
 *
 * Höchstens ein Abruf je Gruppe in `CACHE_TTL_MS`, gleichzeitige Aufrufer
 * teilen sich einen laufenden Abruf. Fehler werden nicht gemerkt. Der
 * Speicher lebt je Instanz von Cloud Run; mehrere Instanzen fragen also je
 * einmal — das bleibt eine kleine, feste Zahl statt einer je Bildschirm.
 *
 * Nicht für das Anlegen eines Einsatzes aus einem neuen Alarm
 * (`/api/einsatz`): Dort muss der gerade eingegangene Alarm dabei sein.
 */
export const CACHE_TTL_MS = 5_000;

const cache = new Map<string, { at: number; alarms: BlaulichtSmsAlarm[] }>();
const inflight = new Map<string, Promise<BlaulichtSmsAlarm[]>>();

export function fetchBlaulichtSmsAlarmsCached(
  groupId: string,
  now: number = Date.now(),
): Promise<BlaulichtSmsAlarm[]> {
  const cached = cache.get(groupId);
  if (cached && now - cached.at < CACHE_TTL_MS) return Promise.resolve(cached.alarms);
  const running = inflight.get(groupId);
  if (running) return running;

  const request = fetchBlaulichtSmsAlarms(groupId)
    .then((alarms) => {
      cache.set(groupId, { at: now, alarms });
      return alarms;
    })
    .finally(() => inflight.delete(groupId));
  inflight.set(groupId, request);
  return request;
}

/** Nur für Tests. */
export function clearAlarmCache() {
  cache.clear();
  inflight.clear();
}
