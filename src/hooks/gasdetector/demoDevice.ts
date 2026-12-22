import { createSimulationStore } from '../simulationStore';
import { GasChannelReading, GasReading } from './types';

export const DEMO_DEVICE = { id: 'demo', name: 'X-am 2800 (Simulation)' };

export type DemoGas = 'ch4' | 'o2' | 'co' | 'h2s';

interface DemoSensor {
  gas: DemoGas;
  name: string;
  cas: string;
  unit: string;
  max: number;
  step: number;
  decimals: number;
  calm: number;
  /** Demo thresholds only; a real device reports its alarms itself. */
  isA1: (value: number) => boolean;
  isA2: (value: number) => boolean;
}

export const DEMO_SENSORS: readonly DemoSensor[] = [
  {
    gas: 'ch4', name: 'ch4', cas: '74-82-8', unit: '%UEG',
    max: 100, step: 1, decimals: 0, calm: 0,
    isA1: (v) => v >= 20, isA2: (v) => v >= 40,
  },
  {
    gas: 'o2', name: 'O2', cas: '7782-44-7', unit: 'Vol%',
    max: 25, step: 0.1, decimals: 1, calm: 20.9,
    isA1: (v) => v < 19, isA2: (v) => v < 17 || v > 23,
  },
  {
    gas: 'co', name: 'CO', cas: '630-08-0', unit: 'ppm',
    max: 300, step: 1, decimals: 0, calm: 0,
    isA1: (v) => v >= 30, isA2: (v) => v >= 60,
  },
  {
    gas: 'h2s', name: 'H2S', cas: '7783-06-4', unit: 'ppm',
    max: 50, step: 0.5, decimals: 1, calm: 0,
    isA1: (v) => v >= 5, isA2: (v) => v >= 10,
  },
];

export interface DemoState {
  enabled: boolean;
  minimized: boolean;
  /** `false` simulates a lost connection. */
  inRange: boolean;
  battery: number;
  deviceError: boolean;
  /** `null`: the sensor reports no valid value. */
  values: Record<DemoGas, number | null>;
}

const CALM: DemoState['values'] = { ch4: 0, o2: 20.9, co: 0, h2s: 0 };

export const DEMO_PRESETS = {
  calm: CALM,
  methane: { ch4: 28, o2: 20.3, co: 0, h2s: 0 },
  fire: { ch4: 5, o2: 16.5, co: 180, h2s: 0 },
} as const satisfies Record<string, DemoState['values']>;

const INITIAL: DemoState = {
  enabled: false,
  minimized: false,
  inRange: true,
  battery: 76,
  deviceError: false,
  values: CALM,
};

/** `?gasDemo=1` turns the simulation on for this tab, `?gasDemo=0` off. */
const store = createSimulationStore<DemoState>('gasDemo', INITIAL);
export const subscribeDemo = store.subscribe;
export const getDemoState = store.get;
export const getServerDemoState = store.getInitial;
export const updateDemo = store.update;
export const restoreDemo = store.restore;

export function demoReading(demo: DemoState, now: number): GasReading {
  return {
    timestamp: now,
    channels: DEMO_SENSORS.map((s, i): GasChannelReading => {
      const value = demo.values[s.gas];
      let flags = 0;
      if (value === null) flags = 0x0100;
      else if (s.isA2(value)) flags = 0x0004;
      else if (s.isA1(value)) flags = 0x0001;
      return {
        id: i + 1,
        gas: s.name,
        cas: s.cas,
        unit: s.unit,
        value,
        decimals: s.decimals,
        state: flags,
        updatedAt: now,
      };
    }),
    batteryPct: demo.battery,
    deviceError: demo.deviceError,
    deviceWarning: false,
    model: DEMO_DEVICE.name,
  };
}
