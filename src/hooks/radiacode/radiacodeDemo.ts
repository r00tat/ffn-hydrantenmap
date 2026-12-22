import { useSyncExternalStore } from 'react';
import { createSimulationStore } from '../simulationStore';
import { BleAdapter } from './bleAdapter';
import { RadiacodeClient, SessionEvent } from './client';
import { SpectrumSnapshot } from './protocol';
import {
  RadiacodeDeviceRef,
  RadiacodeMeasurement,
  RadiacodeSettings,
} from './types';

export const RADIACODE_DEMO_DEVICE: RadiacodeDeviceRef = {
  id: 'demo',
  name: 'RadiaCode',
  serial: 'Simulation',
};

export type DemoSource = 'background' | 'Cs-137' | 'Co-60';
export const DEMO_SOURCES: readonly DemoSource[] = ['background', 'Cs-137', 'Co-60'];

export interface RadiacodeDemoState {
  enabled: boolean;
  /** µSv/h */
  doseRate: number;
  /** Decides the peaks of the spectrum, not the dose rate. */
  source: DemoSource;
  battery: number;
  /** `false` simulates a lost connection. */
  inRange: boolean;
}

export const radiacodeDemo = createSimulationStore<RadiacodeDemoState>(
  'radiacodeDemo',
  { enabled: false, doseRate: 0.1, source: 'background', battery: 80, inRange: true },
);

export function useRadiacodeDemo(): RadiacodeDemoState {
  return useSyncExternalStore(
    radiacodeDemo.subscribe,
    radiacodeDemo.get,
    radiacodeDemo.getInitial,
  );
}

/** Carries no data; the demo client reads the state directly. */
export const radiacodeDemoAdapter: BleAdapter = {
  isSupported: () => true,
  requestDevice: async () => RADIACODE_DEMO_DEVICE,
  getConnectedDevices: async () => [],
  connect: async () => {},
  disconnect: async () => {},
  onNotification: async () => () => {},
  write: async () => {},
};

const CHANNELS = 1024;
const KEV_PER_CHANNEL = 3;
/** Line energy in keV and its share of all counts. */
const LINES: Record<DemoSource, [energy: number, share: number][]> = {
  background: [[1460.8, 0.02]],
  'Cs-137': [[661.7, 0.3]],
  'Co-60': [[1173.2, 0.12], [1332.5, 0.1]],
};

/** Share of the counts per channel; adds up to 1. */
export function demoSpectrumShape(source: DemoSource): number[] {
  const shape = Array.from({ length: CHANNELS }, (_, i) =>
    Math.exp((-i * KEV_PER_CHANNEL) / 300),
  );
  const scale = (values: number[], total: number) => {
    const sum = values.reduce((a, b) => a + b, 0);
    return values.map((v) => (v / sum) * total);
  };
  const lines = LINES[source];
  let result = scale(shape, 1 - lines.reduce((a, [, share]) => a + share, 0));
  for (const [energy, share] of lines) {
    // About 8 % resolution at 662 keV, as with a small scintillator.
    const sigma = 0.034 * 662 * Math.sqrt(energy / 662);
    const peak = scale(
      shape.map((_, i) =>
        Math.exp(-(((i * KEV_PER_CHANNEL - energy) / sigma) ** 2) / 2),
      ),
      share,
    );
    result = result.map((v, i) => v + peak[i]);
  }
  return result;
}

/** Simulated values scatter a little, otherwise the chart is a flat line. */
const scatter = (value: number, relative: number) =>
  value * (1 + (Math.random() * 2 - 1) * relative);

const SETTINGS: RadiacodeSettings = {
  doseRateAlarm1uRh: 100,
  doseRateAlarm2uRh: 1000,
  doseAlarm1uR: 1000,
  doseAlarm2uR: 10000,
  soundOn: true,
  soundVolume: 5,
  vibroOn: true,
  ledsOn: true,
  doseUnitsSv: true,
  countRateCpm: false,
  doseRateNSvh: false,
};

export function createRadiacodeDemoClient(): RadiacodeClient {
  const sessionListeners = new Set<(e: SessionEvent) => void>();
  let poll: ReturnType<typeof setInterval> | undefined;
  let spectrumPoll: ReturnType<typeof setInterval> | undefined;
  let lost = false;
  let dose = 0;
  let doseSeconds = 0;
  let counts = new Array<number>(CHANNELS).fill(0);
  let spectrumSeconds = 0;
  let settings = SETTINGS;

  const measure = (seconds: number): RadiacodeMeasurement | null => {
    const demo = radiacodeDemo.get();
    if (demo.inRange === lost) {
      lost = !demo.inRange;
      sessionListeners.forEach((l) => l(lost ? 'reconnecting' : 'reconnected'));
    }
    const cps = scatter(5 + demo.doseRate * 30, 0.05);
    // The device keeps counting while the connection is lost.
    const shape = demoSpectrumShape(demo.source);
    counts = counts.map((c, i) => c + shape[i] * cps * seconds);
    spectrumSeconds += seconds;
    dose += (demo.doseRate * seconds) / 3600;
    doseSeconds += seconds;
    if (lost) return null;
    return {
      timestamp: Date.now(),
      dosisleistung: scatter(demo.doseRate, 0.05),
      cps,
      dosisleistungErrPct: 5,
      cpsErrPct: 5,
      dose,
      durationSec: Math.round(doseSeconds),
      temperatureC: 21,
      chargePct: demo.battery,
    };
  };

  const client: Pick<
    RadiacodeClient,
    | 'connect' | 'disconnect' | 'startPolling' | 'onSessionEvent'
    | 'startSpectrumPolling' | 'stopSpectrumPolling' | 'specReset'
    | 'getDeviceInfo' | 'readSettings' | 'writeSettings' | 'playSignal'
    | 'doseReset'
  > = {
    connect: async () => {},
    async disconnect() {
      clearInterval(poll);
      clearInterval(spectrumPoll);
      sessionListeners.clear();
    },
    startPolling(onMeasurement, intervalMs = 500) {
      clearInterval(poll);
      poll = setInterval(() => {
        const m = measure(intervalMs / 1000);
        if (m) onMeasurement(m);
      }, intervalMs);
    },
    onSessionEvent(handler) {
      sessionListeners.add(handler);
      return () => {
        sessionListeners.delete(handler);
      };
    },
    startSpectrumPolling(onSnapshot, intervalMs = 2000) {
      clearInterval(spectrumPoll);
      spectrumPoll = setInterval(() => {
        if (lost) return;
        const snapshot: SpectrumSnapshot = {
          durationSec: Math.round(spectrumSeconds),
          coefficients: [0, KEV_PER_CHANNEL, 0],
          counts: counts.map(Math.round),
          timestamp: Date.now(),
        };
        onSnapshot(snapshot);
      }, intervalMs);
    },
    stopSpectrumPolling() {
      clearInterval(spectrumPoll);
    },
    async specReset() {
      counts = new Array<number>(CHANNELS).fill(0);
      spectrumSeconds = 0;
    },
    getDeviceInfo: async () => ({
      firmwareVersion: '0.0',
      bootVersion: '0.0',
      hardwareSerial: RADIACODE_DEMO_DEVICE.serial,
      model: 'RadiaCode (Simulation)',
    }),
    readSettings: async () => ({ settings, unsupportedFields: [] }),
    async writeSettings(patch) {
      settings = { ...settings, ...patch };
    },
    playSignal: async () => {},
    async doseReset() {
      dose = 0;
      doseSeconds = 0;
    },
  };
  // The class has private members; these are all the methods the app calls.
  return client as RadiacodeClient;
}
