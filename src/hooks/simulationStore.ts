import { isSimulationAvailable } from '../common/simulation';

export interface SimulationStore<T extends { enabled: boolean }> {
  get: () => T;
  getInitial: () => T;
  subscribe: (listener: () => void) => () => void;
  update: (patch: Partial<T>) => void;
  /** Reads the URL switch `?<key>=1|0` and what this tab remembered. */
  restore: () => void;
}

/**
 * State of a simulated device. Outside React: panel and adapter share it, and
 * it survives changing the page. Never on where simulations are not available.
 */
export function createSimulationStore<T extends { enabled: boolean }>(
  key: string,
  initial: T,
): SimulationStore<T> {
  let state = initial;
  const listeners = new Set<() => void>();

  const update = (patch: Partial<T>) => {
    const enabled = (patch.enabled ?? state.enabled) && isSimulationAvailable();
    if (patch.enabled !== undefined) {
      try {
        window.sessionStorage.setItem(key, enabled ? '1' : '0');
      } catch {
        // Storage blocked: the simulation then ends with a reload.
      }
    }
    state = { ...state, ...patch, enabled };
    listeners.forEach((l) => l());
  };

  return {
    get: () => state,
    getInitial: () => initial,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    update,
    restore() {
      try {
        const wanted =
          new URLSearchParams(window.location.search).get(key) ??
          window.sessionStorage.getItem(key);
        if (wanted !== null && (wanted === '1') !== state.enabled) {
          update({ enabled: wanted === '1' } as Partial<T>);
        }
      } catch {
        // Storage blocked: stays off.
      }
    },
  };
}
