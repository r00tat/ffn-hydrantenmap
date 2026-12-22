'use client';

import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  GasDetectorAdapter,
  GasDetectorSupport,
  getGasDetectorAdapter,
} from '../../hooks/gasdetector/adapter';
import {
  disableAutoConnect,
  loadAutoConnectDevice,
  rememberDevice,
} from '../../hooks/gasdetector/devicePreference';
import { restoreDemo } from '../../hooks/gasdetector/demoDevice';
import { channelFieldKeys } from '../../hooks/gasdetector/reading';
import {
  GasDetectorDeviceRef,
  GasDetectorFailure,
  GasDetectorStatus,
  GasReading,
} from '../../hooks/gasdetector/types';
import useGasDemo from '../../hooks/gasdetector/useGasDemo';

const HISTORY_WINDOW_MS = 5 * 60_000;

/** Values by field key, see `channelFieldKeys`. */
export interface GasSample {
  t: number;
  values: Record<string, number | null>;
}

export interface GasDetectorContextValue {
  /** `null` until the platform check has finished. */
  support: GasDetectorSupport | null;
  status: GasDetectorStatus;
  device: GasDetectorDeviceRef | null;
  /** Only set while connected, so that no outdated number looks current. */
  reading: GasReading | null;
  history: GasSample[];
  error: string | null;
  /** Why the connection was given up, `null` while it is not. */
  failure: GasDetectorFailure | null;
  /** The connection outlived a reload of the page (Android service). */
  resumed: boolean;
  /** Opens the device picker and connects. */
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
}

export const GasDetectorContext =
  createContext<GasDetectorContextValue | null>(null);

export function useGasDetector(): GasDetectorContextValue {
  const ctx = useContext(GasDetectorContext);
  if (!ctx) {
    throw new Error('useGasDetector must be used within a GasDetectorProvider');
  }
  return ctx;
}

function toSample(reading: GasReading): GasSample {
  const keys = channelFieldKeys(reading.channels);
  return {
    t: reading.timestamp,
    values: Object.fromEntries(
      reading.channels.map((c, i) => [keys[i], c.value]),
    ),
  };
}

export function GasDetectorProvider({
  children,
  adapter: providedAdapter,
}: {
  children: ReactNode;
  /** For tests. */
  adapter?: GasDetectorAdapter;
}) {
  const [adapter, setAdapter] = useState<GasDetectorAdapter | null>(
    providedAdapter ?? null,
  );
  const [status, setStatus] = useState<GasDetectorStatus>('idle');
  const [device, setDevice] = useState<GasDetectorDeviceRef | null>(null);
  const [lastReading, setLastReading] = useState<GasReading | null>(null);
  const [history, setHistory] = useState<GasSample[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<GasDetectorFailure | null>(null);
  const [resumed, setResumed] = useState(false);
  // A user action during the asynchronous start check wins over auto-connect.
  const userActedRef = useRef(false);

  const { enabled: demo } = useGasDemo();
  useEffect(() => restoreDemo(), []);

  useEffect(() => {
    if (providedAdapter) return;
    let cancelled = false;
    let current: GasDetectorAdapter | undefined;
    getGasDetectorAdapter(demo)
      .then((next) => {
        if (cancelled) return;
        current = next;
        setAdapter(next);
      })
      .catch((err) => console.error('[GasDetector] adapter failed', err));
    return () => {
      cancelled = true;
      if (!current) return;
      // Switching between simulation and Bluetooth: nothing of the previous
      // device may remain visible. On native the service keeps running.
      if (!current.canAutoConnect) void current.disconnect();
      setAdapter(null);
      setStatus('idle');
      setDevice(null);
      setLastReading(null);
      setHistory([]);
      setError(null);
      setFailure(null);
      setResumed(false);
    };
  }, [providedAdapter, demo]);

  useEffect(() => {
    if (!adapter) return;
    return adapter.subscribe({
      onStatus: (next, reason) => {
        setStatus(next);
        setFailure(reason ?? null);
      },
      onReading: (reading) => {
        setLastReading(reading);
        setHistory((prev) => [
          ...prev.filter((s) => s.t >= reading.timestamp - HISTORY_WINDOW_MS),
          toSample(reading),
        ]);
      },
    });
  }, [adapter]);

  useEffect(() => {
    if (!adapter || adapter.support() !== 'supported') return;
    let cancelled = false;
    (async () => {
      const active = await adapter.getActiveDevice();
      if (cancelled) return;
      if (active) {
        setResumed(true);
        setDevice(active);
        return;
      }
      if (!adapter.canAutoConnect) return;
      const saved = await loadAutoConnectDevice();
      if (!saved || cancelled || userActedRef.current) return;
      setDevice(saved);
      await adapter.connect(saved);
    })().catch((err) =>
      console.warn('[GasDetector] resuming the connection failed', err),
    );
    return () => {
      cancelled = true;
    };
  }, [adapter]);

  // Not when `connect` resolves: on Android that is before the pairing, and a
  // failed one would open the system dialog again at every start.
  useEffect(() => {
    if (status !== 'connected' || !device || !adapter?.canAutoConnect) return;
    rememberDevice(device).catch((err) =>
      console.warn('[GasDetector] remembering the device failed', err),
    );
  }, [adapter, device, status]);

  const connect = useCallback(async () => {
    if (!adapter) return;
    userActedRef.current = true;
    setError(null);
    try {
      const picked = await adapter.requestDevice();
      if (!picked) return;
      setResumed(false);
      setFailure(null);
      setDevice(picked);
      setLastReading(null);
      setHistory([]);
      await adapter.connect(picked);
    } catch (err) {
      console.error('[GasDetector] connect failed', err);
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [adapter]);

  const disconnect = useCallback(async () => {
    if (!adapter) return;
    userActedRef.current = true;
    setError(null);
    await disableAutoConnect();
    await adapter.disconnect();
  }, [adapter]);

  const value = useMemo<GasDetectorContextValue>(
    () => ({
      support: adapter?.support() ?? null,
      status,
      device,
      reading: status === 'connected' ? lastReading : null,
      history,
      error,
      failure,
      resumed,
      connect,
      disconnect,
    }),
    [adapter, status, device, lastReading, history, error, failure, resumed, connect, disconnect],
  );

  return (
    <GasDetectorContext.Provider value={value}>
      {children}
    </GasDetectorContext.Provider>
  );
}

export default GasDetectorProvider;
