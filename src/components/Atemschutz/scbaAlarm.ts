import type { AtemschutzTrupp, Geraetesatz } from '../../common/atemschutz';
import { istVorwarnung } from '../../common/atemschutzUeberwachung';
import { neueHinweise, type Hinweis } from './ueberwachungHinweise';

/**
 * The breathing apparatus alarm that stays on every page until someone
 * acknowledges it. The rules for what is due are those of the monitoring page;
 * this only adds what has been acknowledged on this device.
 */

/** Teams nobody has signed off: after this time a warning is no alarm anymore. */
export const STALE_ALARM_MS = 2 * 60 * 60_000;
const ACK_KEEP_MS = 24 * 60 * 60_000;
const ACK_STORAGE_KEY = 'asue-alarm-ack';

export interface ScbaAlarm extends Hinweis {
  /**
   * Team, warning, stage and due time. A pressure report that moves the retreat
   * makes a new alarm, and so does the step from "in 1 min" to "reached" — an
   * acknowledged warning must not silence the next one.
   */
  alarmId: string;
  /** The retreat time is reached, the team has to turn back now. */
  critical: boolean;
}

/** One alarm per team, the most urgent team first. */
export function dueScbaAlarms(
  teams: AtemschutzTrupp[],
  now: Date,
  vorgabe: Geraetesatz,
): ScbaAlarm[] {
  return neueHinweise(teams, now, { vorgabe })
    .filter(
      (hint) => now.getTime() - Date.parse(hint.warnung.faelligSeit) < STALE_ALARM_MS,
    )
    .map((hint) => {
      const early = istVorwarnung(hint.stand, hint.warnung.key);
      return {
        ...hint,
        alarmId: [hint.id, early ? 'early' : 'due', hint.warnung.faelligSeit].join('@'),
        critical: hint.warnung.key === 'rueckzug' && !early,
      };
    })
    .sort(
      (a, b) =>
        Number(b.critical) - Number(a.critical) ||
        a.stand.minutenBisRueckzug - b.stand.minutenBisRueckzug,
    );
}

/** Alarm ID → time of the acknowledgement in ms. */
export type Acknowledged = Record<string, number>;

export function readAcknowledged(): Acknowledged {
  try {
    const parsed: unknown = JSON.parse(
      window.localStorage.getItem(ACK_STORAGE_KEY) || '{}',
    );
    return parsed && typeof parsed === 'object' ? (parsed as Acknowledged) : {};
  } catch {
    return {};
  }
}

/** Adds an acknowledgement and stores it on the device. */
export function acknowledge(
  current: Acknowledged,
  alarmId: string,
  now: number,
): Acknowledged {
  const next = Object.fromEntries(
    Object.entries({ ...current, [alarmId]: now }).filter(
      ([, at]) => now - at < ACK_KEEP_MS,
    ),
  );
  try {
    window.localStorage.setItem(ACK_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage blocked: the acknowledgement then lasts until the next reload.
  }
  return next;
}

export function isAckStorageEvent(event: StorageEvent): boolean {
  return event.key === ACK_STORAGE_KEY;
}
