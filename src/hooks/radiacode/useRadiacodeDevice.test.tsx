// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BleAdapter } from './bleAdapter';
import { RadiacodeClient } from './client';
import { RadiacodeDeviceRef, RadiacodeMeasurement } from './types';
import { RadiacodeStatus, useRadiacodeDevice } from './useRadiacodeDevice';

interface MockAdapter extends BleAdapter {
  connectCalls: string[];
  disconnectCalls: string[];
}

function makeAdapter(overrides: Partial<BleAdapter> = {}): MockAdapter {
  const connectCalls: string[] = [];
  const disconnectCalls: string[] = [];
  const device: RadiacodeDeviceRef = { id: 'd1', name: 'RC-102', serial: 'SN1' };
  return {
    isSupported: () => true,
    requestDevice: vi.fn(async () => device),
    getConnectedDevices: vi.fn(async () => []),
    connect: vi.fn(async (id: string) => {
      connectCalls.push(id);
    }),
    disconnect: vi.fn(async (id: string) => {
      disconnectCalls.push(id);
    }),
    onNotification: vi.fn(async () => () => {}),
    write: vi.fn(async () => {}),
    ...overrides,
    connectCalls,
    disconnectCalls,
  };
}

interface FakeClient extends RadiacodeClient {
  emit: (m: RadiacodeMeasurement) => void;
}

function makeFakeClientFactory(): {
  factory: (adapter: BleAdapter, deviceId: string) => RadiacodeClient;
  latest: () => FakeClient | null;
} {
  let last: FakeClient | null = null;
  return {
    factory: () => {
      let emitter: ((m: RadiacodeMeasurement) => void) | null = null;
      const client = {
        connect: vi.fn(async () => {}),
        startPolling: vi.fn((cb: (m: RadiacodeMeasurement) => void) => {
          emitter = cb;
        }),
        disconnect: vi.fn(async () => {}),
        emit: (m: RadiacodeMeasurement) => emitter?.(m),
      } as unknown as FakeClient;
      last = client;
      return client;
    },
    latest: () => last,
  };
}

describe('useRadiacodeDevice', () => {
  it('starts in idle state', () => {
    const { result } = renderHook(() => useRadiacodeDevice(makeAdapter()));
    expect(result.current.status).toBe('idle');
    expect(result.current.device).toBeNull();
    expect(result.current.measurement).toBeNull();
  });

  it('scan sets device and returns it', async () => {
    const adapter = makeAdapter();
    const { result } = renderHook(() => useRadiacodeDevice(adapter));
    let scanned: RadiacodeDeviceRef | null = null;
    await act(async () => {
      scanned = await result.current.scan();
    });
    expect((scanned as RadiacodeDeviceRef | null)?.id).toBe('d1');
    expect(result.current.device?.id).toBe('d1');
    expect(result.current.status).toBe('idle');
  });

  it('connect after scan runs client init and moves to connected', async () => {
    const adapter = makeAdapter();
    const { factory, latest } = makeFakeClientFactory();
    const { result } = renderHook(() =>
      useRadiacodeDevice(adapter, { clientFactory: factory }),
    );
    await act(async () => {
      await result.current.scan();
    });
    await act(async () => {
      await result.current.connect();
    });
    expect(result.current.status).toBe('connected');
    expect(adapter.connectCalls).toEqual(['d1']);
    expect(latest()?.connect).toHaveBeenCalled();
    expect(latest()?.startPolling).toHaveBeenCalled();
  });

  it('emits measurement from client callback', async () => {
    const adapter = makeAdapter();
    const { factory, latest } = makeFakeClientFactory();
    const { result } = renderHook(() =>
      useRadiacodeDevice(adapter, { clientFactory: factory }),
    );
    await act(async () => {
      await result.current.scan();
    });
    await act(async () => {
      await result.current.connect();
    });
    const m: RadiacodeMeasurement = {
      dosisleistung: 0.14,
      cps: 5,
      timestamp: 1234,
    };
    await act(async () => {
      latest()?.emit(m);
    });
    expect(result.current.measurement).toMatchObject({
      dosisleistung: 0.14,
      cps: 5,
    });
  });

  it('preserves dose/durationSec/temperatureC/chargePct from earlier RareRecord across polls without them', async () => {
    const adapter = makeAdapter();
    const { factory, latest } = makeFakeClientFactory();
    const { result } = renderHook(() =>
      useRadiacodeDevice(adapter, { clientFactory: factory }),
    );
    await act(async () => {
      await result.current.scan();
    });
    await act(async () => {
      await result.current.connect();
    });
    await act(async () => {
      latest()?.emit({
        dosisleistung: 0.1,
        cps: 3,
        timestamp: 1,
        dose: 420,
        durationSec: 600,
        temperatureC: 24.5,
        chargePct: 88,
      });
    });
    await act(async () => {
      latest()?.emit({ dosisleistung: 0.2, cps: 5, timestamp: 2 });
    });
    expect(result.current.measurement).toMatchObject({
      dosisleistung: 0.2,
      cps: 5,
      dose: 420,
      durationSec: 600,
      temperatureC: 24.5,
      chargePct: 88,
    });
  });

  it('disconnect stops client and resets state', async () => {
    const adapter = makeAdapter();
    const { factory, latest } = makeFakeClientFactory();
    const { result } = renderHook(() =>
      useRadiacodeDevice(adapter, { clientFactory: factory }),
    );
    await act(async () => {
      await result.current.scan();
    });
    await act(async () => {
      await result.current.connect();
    });
    await act(async () => {
      await result.current.disconnect();
    });
    expect(result.current.status).toBe('idle');
    expect(latest()?.disconnect).toHaveBeenCalled();
  });

  it('scan failure sets error status', async () => {
    const adapter = makeAdapter({
      requestDevice: vi.fn(async () => {
        throw new Error('User cancelled');
      }),
    });
    const { result } = renderHook(() => useRadiacodeDevice(adapter));
    await act(async () => {
      await result.current.scan();
    });
    expect(result.current.status).toBe('error');
    expect(result.current.error).toBe('User cancelled');
  });

  it('connect failure sets unavailable status', async () => {
    const adapter = makeAdapter();
    const failingFactory = () =>
      ({
        connect: vi.fn(async () => {
          throw new Error('init failed');
        }),
        startPolling: vi.fn(),
        disconnect: vi.fn(async () => {}),
      }) as unknown as RadiacodeClient;
    const { result } = renderHook(() =>
      useRadiacodeDevice(adapter, { clientFactory: failingFactory }),
    );
    await act(async () => {
      await result.current.scan();
    });
    await act(async () => {
      await result.current.connect();
    });
    expect(result.current.status).toBe('unavailable');
    expect(result.current.error).toBe('init failed');
  });
});

describe('useRadiacodeDevice — unavailable/reconnecting', () => {
  it('setzt Status auf "unavailable", wenn adapter.connect() fehlschlägt', async () => {
    const adapter = makeAdapter({
      connect: vi.fn(async () => {
        throw new Error('timeout');
      }),
    });
    const { result } = renderHook(() => useRadiacodeDevice(adapter));
    await act(async () => {
      await result.current.connect({
        id: 'abc',
        name: 'Test',
        serial: 'SN-X',
      });
    });
    expect(result.current.status).toBe('unavailable');
    expect(result.current.error).toContain('timeout');
  });

  // Reconnect-Transition: BleAdapter hat aktuell keinen onDisconnect-Hook
  // (siehe src/hooks/radiacode/bleAdapter.ts). Ein vollständiger
  // Reconnect-Flow wird in einem Folge-Task ergänzt, sobald der Adapter
  // Disconnect-Events liefert. Der Typ 'reconnecting' ist bereits vorgesehen.
  it.skip('wechselt bei unerwartetem Disconnect in "reconnecting"', () => {
    // TODO: implementieren, sobald BleAdapter einen onDisconnect-Hook hat.
  });

  it('akzeptiert den erweiterten Status-Type (compile-time contract)', () => {
    const variants: RadiacodeStatus[] = [
      'idle',
      'scanning',
      'connecting',
      'connected',
      'reconnecting',
      'unavailable',
      'error',
    ];
    expect(variants).toHaveLength(7);
  });

  describe('Abbrechen des Verbindungsaufbaus', () => {
    type ConnState = 'connected' | 'disconnected' | 'reconnecting';
    function nativeLikeAdapter() {
      const listeners = new Set<(s: ConnState) => void>();
      const adapter = makeAdapter({
        onConnectionStateChange: vi.fn((h: (s: ConnState) => void) => {
          listeners.add(h);
          return () => {
            listeners.delete(h);
          };
        }),
      });
      const emit = (s: ConnState) => {
        [...listeners].forEach((h) => h(s));
      };
      return { adapter, emit };
    }

    it('disconnect während des Verbindungsaufbaus stoppt die native Session und wartet nicht auf den Timeout', async () => {
      const { adapter, emit } = nativeLikeAdapter();
      const { factory, latest } = makeFakeClientFactory();
      const { result } = renderHook(() =>
        useRadiacodeDevice(adapter, { clientFactory: factory }),
      );
      const target: RadiacodeDeviceRef = { id: 'd1', name: 'RC-102', serial: 'SN1' };
      let pending: Promise<void> = Promise.resolve();
      await act(async () => {
        pending = result.current.connect(target);
        await Promise.resolve();
      });
      expect(result.current.status).toBe('connecting');

      await act(async () => {
        await result.current.disconnect();
        await pending;
      });

      expect(adapter.disconnectCalls).toEqual(['d1']);
      expect(result.current.status).toBe('idle');
      expect(result.current.error).toBeNull();
      expect(latest()).toBeNull();

      // Ein verspätetes 'connected' des nativen Dienstes darf die Verbindung
      // nicht wiederbeleben.
      await act(async () => {
        emit('connected');
      });
      expect(result.current.status).toBe('idle');
    });

    it('disconnect nach gescheitertem Verbindungsaufbau beendet die weiteren Versuche des nativen Dienstes', async () => {
      const { adapter, emit } = nativeLikeAdapter();
      const { factory } = makeFakeClientFactory();
      const { result } = renderHook(() =>
        useRadiacodeDevice(adapter, { clientFactory: factory }),
      );
      const target: RadiacodeDeviceRef = { id: 'd1', name: 'RC-102', serial: 'SN1' };
      let pending: Promise<void> = Promise.resolve();
      await act(async () => {
        pending = result.current.connect(target);
        await Promise.resolve();
      });
      await act(async () => {
        emit('disconnected');
        await pending;
      });
      expect(result.current.status).toBe('unavailable');

      await act(async () => {
        await result.current.disconnect();
      });
      expect(adapter.disconnectCalls).toEqual(['d1']);
      expect(result.current.status).toBe('idle');
      expect(result.current.error).toBeNull();
    });

    it('trennt erneut, wenn der Adapter erst nach dem Abbrechen zu verbinden beginnt', async () => {
      // adapter.connect() wartet z.B. auf die Berechtigung für Mitteilungen.
      // Das native connect läuft dann nach dem Abbrechen noch an.
      const { adapter } = nativeLikeAdapter();
      let startNative = () => {};
      adapter.connect = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            startNative = resolve;
          }),
      );
      const { result } = renderHook(() => useRadiacodeDevice(adapter));
      let pending: Promise<void> = Promise.resolve();
      await act(async () => {
        pending = result.current.connect({ id: 'd1', name: 'RC', serial: 'S' });
        await Promise.resolve();
      });
      await act(async () => {
        await result.current.disconnect();
      });
      expect(adapter.disconnectCalls).toEqual(['d1']);
      await act(async () => {
        startNative();
        await pending;
      });
      expect(adapter.disconnectCalls).toEqual(['d1', 'd1']);
      expect(result.current.status).toBe('idle');
    });

    it('disconnect ohne Gerät ruft den Adapter nicht auf', async () => {
      const adapter = makeAdapter();
      const { result } = renderHook(() => useRadiacodeDevice(adapter));
      await act(async () => {
        await result.current.disconnect();
      });
      expect(adapter.disconnectCalls).toEqual([]);
      expect(result.current.status).toBe('idle');
    });
  });
});
