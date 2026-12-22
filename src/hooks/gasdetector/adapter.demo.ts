import { GasDetectorAdapter, GasDetectorListener } from './adapter';
import { DEMO_DEVICE, demoReading, getDemoState } from './demoDevice';
import { GasDetectorStatus } from './types';

const CONNECT_DELAY_MS = 1_000;
const TICK_MS = 500;

/** Connects to the simulated device that the simulation panel controls. */
export function createDemoGasDetectorAdapter(): GasDetectorAdapter {
  const listeners = new Set<GasDetectorListener>();
  let connectTimer: ReturnType<typeof setTimeout> | undefined;
  let ticker: ReturnType<typeof setInterval> | undefined;
  let status: GasDetectorStatus = 'idle';

  const setStatus = (next: GasDetectorStatus) => {
    if (status === next) return;
    status = next;
    listeners.forEach((l) => l.onStatus(next));
  };
  const stop = () => {
    clearTimeout(connectTimer);
    clearInterval(ticker);
  };
  const tick = () => {
    const demo = getDemoState();
    if (!demo.inRange) {
      setStatus('reconnecting');
      return;
    }
    const reading = demoReading(demo, Date.now());
    listeners.forEach((l) => l.onReading(reading));
    setStatus('connected');
  };

  return {
    canAutoConnect: false,
    support: () => 'supported',
    requestDevice: async () => DEMO_DEVICE,
    getActiveDevice: async () => null,
    async connect() {
      stop();
      setStatus('connecting');
      connectTimer = setTimeout(() => {
        tick();
        ticker = setInterval(tick, TICK_MS);
      }, CONNECT_DELAY_MS);
    },
    async disconnect() {
      stop();
      setStatus('idle');
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
