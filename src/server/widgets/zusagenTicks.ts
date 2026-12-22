import 'server-only';

import type { CrewAlarm } from '../../common/crewMerge';
import { FIRECALL_COLLECTION_ID, type Firecall } from '../../components/firebase/firestore';
import { loadHiddenRecipients } from '../blaulichtsms/fetchAlarms';
import { enqueueCloudTask, taskNamePart, type EnqueueResult } from '../cloudTasks';
import { syncCrewFromAlarms } from '../crew/syncCrewFromAlarms';
import { syncFirecallCrewFromBlaulichtSms } from '../crew/syncFirecallCrew';
import { firestore } from '../firebase/admin';
import { devicesForGroup } from './widgetDevices';
import { sendZusagenWidgetUpdate } from './zusagenWidgetUpdate';
import { groupHasFeature } from '../groups/featureCheck';

/**
 * Die Kette des Zusagen-Widgets am Server (docs/startbildschirm.md,
 * „Zusagen-Widget"): Nach dem Alarm holt ein Cloud Task die Zusagen, gleicht
 * die Besatzung ab, schickt den Stand an die Widgets der Gruppe und plant den
 * nächsten Tick — 10 s in den ersten 10 Minuten, dann 30 s, Schluss 20 Minuten
 * nach dem Alarm. Nur, solange ein Zusagen-Widget der Gruppe angemeldet ist.
 *
 * **Doppelte Ketten:** Ein zweiter Alarm zum selben Einsatz startet eine
 * zweite Kette. Die Zeitpunkte liegen deshalb auf einem festen Raster (10 s
 * bzw. 30 s), und der Aufgabenname enthält Einsatz und Zeitschlitz. Beide
 * Ketten landen so beim nächsten Schritt auf demselben Namen; Cloud Tasks
 * lehnt den zweiten mit `ALREADY_EXISTS` ab, und die abgelehnte Kette endet.
 */

export const ZUSAGEN_TICK_PATH = '/api/widgets/zusagen-tick';
/** Schneller Takt bis so lange nach dem Alarm. */
export const ZUSAGEN_FAST_PHASE_MS = 10 * 60_000;
/** Ende der Kette nach dem Alarm. */
export const ZUSAGEN_CHAIN_MS = 20 * 60_000;
export const ZUSAGEN_FAST_INTERVAL_MS = 10_000;
export const ZUSAGEN_SLOW_INTERVAL_MS = 30_000;
/** Raster des Aufgabennamens. */
const SLOT_MS = 10_000;
/** Wer den Abgleich der Besatzung geschrieben hat (`updatedBy`). */
export const ZUSAGEN_EDITOR = 'Zusagen-Widget';

/**
 * Wann der nächste Tick läuft, oder `undefined`, wenn die Kette endet: der
 * nächste Rasterpunkt des Takts **nach** `now` (aufgerundet), damit zwei
 * Ketten zusammenfallen. Aufrunden statt runden: Ein verspäteter Tick
 * (Kaltstart, Warteschlange) übersprünge beim Runden einen Schlitz. Liegt
 * `now` genau auf dem Raster, ist es der übernächste Punkt — der eigene
 * Schlitz ist als Aufgabenname schon vergeben.
 */
export function nextZusagenTickAt(alarmAt: number, now: number): number | undefined {
  const interval =
    now < alarmAt + ZUSAGEN_FAST_PHASE_MS
      ? ZUSAGEN_FAST_INTERVAL_MS
      : now < alarmAt + ZUSAGEN_CHAIN_MS
        ? ZUSAGEN_SLOW_INTERVAL_MS
        : undefined;
  if (interval === undefined) return undefined;
  return Math.floor(now / interval) * interval + interval;
}

/** Name der Aufgabe: Einsatz und Zeitschlitz (10 s). */
export function zusagenTaskId(firecallId: string, at: number): string {
  return `zusagen-${taskNamePart(firecallId)}-${Math.round(at / SLOT_MS)}`;
}

export type ZusagenScheduleResult = EnqueueResult | { status: 'ended' };

/** Plant den nächsten Tick; nach 20 Minuten nichts mehr. */
export async function scheduleZusagenTick(
  firecallId: string,
  alarmAt: number,
  now: number,
): Promise<ZusagenScheduleResult> {
  const at = nextZusagenTickAt(alarmAt, now);
  if (at === undefined) return { status: 'ended' };
  return enqueueCloudTask({
    taskId: zusagenTaskId(firecallId, at),
    scheduleTime: new Date(at).toISOString(),
    path: ZUSAGEN_TICK_PATH,
    body: { firecallId, alarmAt },
    logLabel: 'Zusagen-Widget-Kette',
  });
}

/**
 * Start aus `POST /api/einsatz`: Nur mit angemeldetem Zusagen-Widget der
 * Gruppe gleicht er die Besatzung mit den eben geladenen Alarmen ab, schickt
 * den ersten Stand und plant den ersten Tick. Ohne Queue (lokal) bleibt es
 * beim ersten Stand. Wirft nie: Der Alarm darf am Widget nicht scheitern.
 */
export async function startZusagenChain({
  firecallId,
  groupId,
  alarmAt,
  now = Date.now(),
}: {
  firecallId: string;
  groupId: string;
  alarmAt: number;
  now?: number;
}): Promise<void> {
  // Bewusst schlank: nur prüfen und den ersten Tick planen (spätestens 10 s
  // später). Abgleich und erster Versand laufen im Tick, also in einer eigenen
  // Anfrage von Cloud Tasks. Nach der Antwort (`after()`) bekäme die Arbeit
  // auf Cloud Run mit `cpu_idle` womöglich keine CPU mehr.
  try {
    const devices = await devicesForGroup(groupId, 'zusagen');
    if (devices.length === 0) return;
    if (!(await groupHasFeature(groupId, 'einteilung'))) return;
    await scheduleZusagenTick(firecallId, alarmAt, now);
  } catch (err) {
    console.warn(`Zusagen-Widget: Start der Kette für ${firecallId} fehlgeschlagen`, err);
  }
}

export type ZusagenTickResult =
  | { status: 'continued'; schedule: ZusagenScheduleResult; failed?: true }
  | { status: 'ended'; reason: 'expired' | 'noFirecall' | 'noDevice' | 'disabled' };

/**
 * Ein Tick der Kette. Endet ohne Folge-Task, wenn der Alarm älter als 20
 * Minuten ist, der Einsatz fehlt oder kein Zusagen-Widget der Gruppe mehr
 * angemeldet ist. Fehler beim Abgleich oder Versand werden geloggt, der
 * nächste Tick wird trotzdem geplant.
 *
 * Scheitert schon das Lesen von Einsatz oder Geräten (Firestore kurz nicht
 * erreichbar), ist das kein Ende: Der Tick plant den nächsten (`failed`), bis
 * die 20 Minuten um sind. Sonst endete die Kette an einem vorübergehenden
 * Fehler still — die Route antwortet ja trotzdem mit 200.
 */
export async function runZusagenTick(
  { firecallId, alarmAt }: { firecallId: string; alarmAt: number },
  now: number = Date.now(),
): Promise<ZusagenTickResult> {
  if (now >= alarmAt + ZUSAGEN_CHAIN_MS) return { status: 'ended', reason: 'expired' };
  let firecall: Firecall | undefined;
  try {
    const snap = await firestore.collection(FIRECALL_COLLECTION_ID).doc(firecallId).get();
    firecall = snap.exists ? (snap.data() as Firecall | undefined) : undefined;
    if (!firecall || firecall.deleted === true || !firecall.group) {
      return { status: 'ended', reason: 'noFirecall' };
    }
    const devices = await devicesForGroup(firecall.group, 'zusagen');
    if (devices.length === 0) return { status: 'ended', reason: 'noDevice' };
    if (!(await groupHasFeature(firecall.group, 'einteilung'))) {
      return { status: 'ended', reason: 'disabled' };
    }
  } catch (err) {
    console.warn(`Zusagen-Widget: Tick für ${firecallId} konnte nicht lesen, plane den nächsten`, err);
    return {
      status: 'continued',
      schedule: await scheduleZusagenTick(firecallId, alarmAt, now),
      failed: true,
    };
  }

  try {
    await syncFirecallCrewFromBlaulichtSms(firecallId, firecall, ZUSAGEN_EDITOR);
  } catch (err) {
    console.warn(`Zusagen-Widget: Abgleich der Besatzung für ${firecallId} fehlgeschlagen`, err);
  }
  await sendZusagenWidgetUpdate(firecallId, now);
  return { status: 'continued', schedule: await scheduleZusagenTick(firecallId, alarmAt, now) };
}
