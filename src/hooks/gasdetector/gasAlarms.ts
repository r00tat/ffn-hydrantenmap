import { channelStateLabels } from './reading';
import { GasChannelReading, GasReading } from './types';

/**
 * A channel has to stay without alarm this long before the all-clear, so that
 * a value hovering around the threshold does not flood the diary.
 */
export const CLEAR_AFTER_MS = 10_000;

/** A1, A2, A3, STEL and TWA; sensor faults are not threshold alarms. */
const THRESHOLD_MASK = 0x00ff;
const A1_MASK = 0x0003;

export interface GasAlarm {
  channel: GasChannelReading;
  /** Stages that were active last, e.g. `['A2']`. */
  labels: string[];
  severe: boolean;
  /** Stages already reported since the last all-clear. */
  reported: string[];
  /** Since when the channel has been without alarm, while waiting. */
  clearSince?: number;
}

export type GasAlarms = Readonly<Record<number, GasAlarm>>;

export interface GasAlarmEvent {
  kind: 'raised' | 'cleared';
  channel: GasChannelReading;
  labels: string[];
  at: number;
}

/**
 * Starts the wait for the all-clear anew. For every gap in the observation:
 * nobody knows whether the value was in alarm meanwhile.
 */
export function restartClearing(alarms: GasAlarms): GasAlarms {
  return Object.fromEntries(
    Object.entries(alarms).map(([id, a]) => [id, { ...a, clearSince: undefined }]),
  );
}

const STORAGE_KEY = 'gasdetector.alarms';

/** Alarms already reported before the page was reloaded. */
export function loadGasAlarms(): GasAlarms {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored ? restartClearing(JSON.parse(stored) as GasAlarms) : {};
  } catch {
    return {};
  }
}

export function storeGasAlarms(alarms: GasAlarms): void {
  try {
    if (Object.keys(alarms).length === 0) {
      window.localStorage.removeItem(STORAGE_KEY);
    } else {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(alarms));
    }
  } catch {
    // Storage blocked: a reload then reports a running alarm again.
  }
}

/**
 * Follows the threshold alarms of all channels. A missing value never counts
 * as an all-clear. `reading` must already be free of stale values.
 */
export function updateGasAlarms(
  previous: GasAlarms,
  reading: GasReading,
  now: number,
): { alarms: GasAlarms; events: GasAlarmEvent[] } {
  const alarms: Record<number, GasAlarm> = { ...previous };
  const events: GasAlarmEvent[] = [];
  for (const channel of reading.channels) {
    const active = alarms[channel.id];
    const state = channel.state & THRESHOLD_MASK;
    const labels = channelStateLabels({ ...channel, state });
    if (labels.length > 0) {
      const reported = active?.reported ?? [];
      const added = labels.filter((label) => !reported.includes(label));
      alarms[channel.id] = {
        channel,
        labels,
        severe: (state & ~A1_MASK) !== 0,
        reported: [...reported, ...added],
      };
      if (added.length > 0) {
        events.push({ kind: 'raised', channel, labels, at: reading.timestamp });
      }
    } else if (active) {
      const clearSince =
        channel.value === null ? undefined : (active.clearSince ?? now);
      if (clearSince !== undefined && now - clearSince >= CLEAR_AFTER_MS) {
        delete alarms[channel.id];
        events.push({
          kind: 'cleared',
          channel,
          labels: active.reported,
          at: clearSince,
        });
      } else {
        alarms[channel.id] = { ...active, channel, clearSince };
      }
    }
  }
  return { alarms, events };
}
