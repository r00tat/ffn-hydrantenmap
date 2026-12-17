import { RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { BleAdapter } from './bleAdapter';
import { RadiacodeClient } from './client';
import { RadiacodeDeviceRef, RadiacodeMeasurement } from './types';

export type RadiacodeStatus =
  | 'idle'
  | 'scanning'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'unavailable'
  | 'error';

export interface UseRadiacodeDeviceResult {
  status: RadiacodeStatus;
  device: RadiacodeDeviceRef | null;
  measurement: RadiacodeMeasurement | null;
  error: string | null;
  scan: () => Promise<RadiacodeDeviceRef | null>;
  connect: (device?: RadiacodeDeviceRef) => Promise<void>;
  disconnect: () => Promise<void>;
  /**
   * Spiegelt eine bereits bestehende native BLE-Verbindung in den Hook-State,
   * ohne einen neuen Verbindungsaufbau anzustoßen. Erwartet, dass der native
   * Foreground-Service bereits verbunden ist (Caller stellt das via
   * `RadiacodeNotification.getState()` sicher). Erzeugt einen
   * `RadiacodeClient`, registriert den Polling-Listener und setzt den
   * Status auf 'connected' — kein `adapter.connect`, kein Handshake.
   */
  adoptExistingConnection: (device: RadiacodeDeviceRef) => Promise<void>;
  clientRef: RefObject<RadiacodeClient | null>;
}

interface ConnectAttempt {
  deviceId: string;
  cancelled: boolean;
  /** Beendet das Warten auf 'connected' sofort, statt den Timeout abzuwarten. */
  abortWait: (() => void) | null;
}

class ConnectCancelled extends Error {
  constructor() {
    super('Verbindungsaufbau abgebrochen');
    this.name = 'ConnectCancelled';
  }
}

export interface UseRadiacodeDeviceOptions {
  pollIntervalMs?: number;
  clientFactory?: (adapter: BleAdapter, deviceId: string) => RadiacodeClient;
}

export function useRadiacodeDevice(
  adapter: BleAdapter,
  options: UseRadiacodeDeviceOptions = {},
): UseRadiacodeDeviceResult {
  const { pollIntervalMs = 500, clientFactory } = options;
  const [status, setStatus] = useState<RadiacodeStatus>('idle');
  const [device, setDevice] = useState<RadiacodeDeviceRef | null>(null);
  const [measurement, setMeasurement] =
    useState<RadiacodeMeasurement | null>(null);
  const [error, setError] = useState<string | null>(null);

  const stateRef = useRef<{
    adapter: BleAdapter;
    device: RadiacodeDeviceRef | null;
    client: RadiacodeClient | null;
  }>({ adapter, device: null, client: null });
  const clientRef = useRef<RadiacodeClient | null>(null);

  useEffect(() => {
    stateRef.current.adapter = adapter;
    const unsub = adapter.onConnectionStateChange?.((s) => {
      console.log('[useRadiacodeDevice] adapter state change:', s);
      // Wenn der native Teil von sich aus den Status ändert, ziehen wir das
      // in den Hook-State nach. 'connected' wird ohne aktiven Client (initialer
      // Connect-Flow) ignoriert — diesen Fall steuert connect() selbst.
      if (s === 'reconnecting') setStatus('reconnecting');
      else if (s === 'connected' && stateRef.current.client) {
        // Auto-Reconnect erfolgreich (nativer Foreground-Service hat die
        // GATT-Session erneuert): Status aus 'reconnecting' zurück auf
        // 'connected' setzen, sonst bleibt die UI hängen.
        setError(null);
        setStatus('connected');
      } else if (s === 'disconnected' && stateRef.current.client) {
        // Wenn wir eigentlich ein Client-Objekt haben, aber der Adapter 'disconnected'
        // meldet, ist der Link weg.
        setStatus('unavailable');
      }
    });
    return unsub;
  }, [adapter]);

  const scan = useCallback(async (): Promise<RadiacodeDeviceRef | null> => {
    setError(null);
    setStatus('scanning');
    try {
      const d = await adapter.requestDevice();
      setDevice(d);
      stateRef.current.device = d;
      setStatus('idle');
      return d;
    } catch (e) {
      setStatus('error');
      setError(e instanceof Error ? e.message : String(e));
      return null;
    }
  }, [adapter]);

  // Laufender Verbindungsaufbau. disconnect() bricht ihn ab: Der Aufbau
  // wartet dann nicht mehr auf 'connected' und setzt weder Fehler noch Status.
  const attemptRef = useRef<ConnectAttempt | null>(null);
  const connectingRef = useRef<string | null>(null);
  // Ziel des letzten Verbindungsaufbaus. Scheitert er, steht das Gerät noch
  // nicht im State, der native Dienst versucht aber trotzdem weiter.
  const lastTargetIdRef = useRef<string | null>(null);

  const disconnect = useCallback(async () => {
    const attempt = attemptRef.current;
    if (attempt) {
      attempt.cancelled = true;
      attempt.abortWait?.();
      attemptRef.current = null;
      connectingRef.current = null;
    }
    const client = stateRef.current.client;
    stateRef.current.client = null;
    clientRef.current = null;
    if (client) {
      try {
        await client.disconnect();
      } catch {
        // best-effort
      }
    } else {
      // Ohne Client läuft der Verbindungsaufbau noch oder ist gescheitert.
      // Der native Foreground-Service versucht in beiden Fällen mit Backoff
      // weiter, bis er ACTION_BLE_DISCONNECT bekommt — deshalb auch hier den
      // Adapter trennen, sonst verbindet er sich später doch noch.
      const deviceId =
        attempt?.deviceId ??
        lastTargetIdRef.current ??
        stateRef.current.device?.id;
      if (deviceId) {
        try {
          await stateRef.current.adapter.disconnect(deviceId);
        } catch {
          // best-effort
        }
      }
    }
    lastTargetIdRef.current = null;
    setError(null);
    setStatus('idle');
    setMeasurement(null);
  }, []);
  const connect = useCallback(
    async (maybeDevice?: RadiacodeDeviceRef) => {
      const target = maybeDevice ?? stateRef.current.device;
      if (!target) {
        setError('Kein Gerät ausgewählt');
        setStatus('error');
        return;
      }
      if (connectingRef.current === target.id) return;
      connectingRef.current = target.id;
      const attempt: ConnectAttempt = {
        deviceId: target.id,
        cancelled: false,
        abortWait: null,
      };
      attemptRef.current = attempt;
      lastTargetIdRef.current = target.id;
      const throwIfCancelled = () => {
        if (attempt.cancelled) throw new ConnectCancelled();
      };

      setError(null);
      setStatus('connecting');
      let client: RadiacodeClient | null = null;
      let connectedAfterCancel = false;
      try {
        // Check if already connected via adapter
        const connected = await adapter.getConnectedDevices();
        throwIfCancelled();
        const isAlreadyConnected = connected.some(d => d.id === target.id);

        if (!isAlreadyConnected) {
          // start connection
          await adapter.connect(target.id);
          connectedAfterCancel = attempt.cancelled;
          throwIfCancelled();

          // Bei nativem Adapter warten wir bis zu 10s auf das 'connected' Event,
          // bevor wir den Status auf 'connected' setzen. Sonst zeigt die UI
          // sofort "Verbunden", obwohl die GATT-Session noch gar nicht steht.
          if (adapter.onConnectionStateChange) {
            await new Promise<void>((resolve, reject) => {
              const timeout = setTimeout(() => {
                unsub();
                reject(new Error('Verbindungs-Timeout (Gerät eingeschaltet?)'));
              }, 10000);
              const unsub = adapter.onConnectionStateChange!((s) => {
                if (s === 'connected') {
                  clearTimeout(timeout);
                  unsub();
                  resolve();
                } else if (s === 'disconnected') {
                  // Initialer connect schlug fehl (z.B. Device off)
                  clearTimeout(timeout);
                  unsub();
                  reject(new Error('Gerät nicht erreichbar'));
                }
              });
              attempt.abortWait = () => {
                clearTimeout(timeout);
                unsub();
                reject(new ConnectCancelled());
              };
            });
            attempt.abortWait = null;
          }
        } else {
          console.log('[useRadiacodeDevice] Device already connected, skipping adapter.connect');
        }

        client = clientFactory
          ? clientFactory(adapter, target.id)
          : new RadiacodeClient(adapter, target.id);

        setDevice(target);
        stateRef.current.device = target;

        await client.connect();
        throwIfCancelled();
        client.startPolling(
          (m) => {
            // Rare-Record-Felder (dose, durationSec, temperatureC, chargePct)
            // liefert das Gerät nur alle paar Sekunden. extractLatestMeasurement
            // und die native Bridge lassen diese Keys komplett weg, wenn kein 
            // Rare-Record vorlag.
            // Wir mergen hier: Nur Felder die in 'm' vorhanden sind und einen
            // Wert haben (nicht null/undefined) überschreiben den alten State.
            setMeasurement((prev) => {
              if (!prev) return m;
              const next = { ...prev };
              for (const [key, val] of Object.entries(m)) {
                if (val != null) {
                  (next as any)[key] = val;
                }
              }
              return next;
            });
          },
          pollIntervalMs,
        );
        stateRef.current.client = client;
        clientRef.current = client;
        setStatus('connected');
      } catch (e) {
        if (attempt.cancelled) {
          // disconnect() hat abgebrochen und den Status schon gesetzt. Ein
          // schon erzeugter Client darf nicht weiter pollen.
          if (client) {
            client.disconnect().catch(() => {
              // best-effort
            });
          } else if (connectedAfterCancel && !attemptRef.current) {
            // adapter.connect() wartet erst auf Berechtigungen. Kam das
            // Trennen währenddessen, lief es ins Leere und der native Dienst
            // startete danach doch noch — samt endloser Reconnect-Schleife.
            // Ein inzwischen neu begonnener Aufbau bleibt unberührt.
            await adapter.disconnect(target.id).catch(() => {
              // best-effort
            });
          }
          return;
        }
        setError(e instanceof Error ? e.message : String(e));
        setStatus('unavailable');
      } finally {
        if (attemptRef.current === attempt) {
          attemptRef.current = null;
          connectingRef.current = null;
        }
      }
    },
    [adapter, clientFactory, pollIntervalMs],
  );

  const adoptExistingConnection = useCallback(
    async (target: RadiacodeDeviceRef): Promise<void> => {
      if (stateRef.current.client) {
        // Bereits adoptiert — nichts zu tun.
        return;
      }
      setError(null);
      const client = clientFactory
        ? clientFactory(adapter, target.id)
        : new RadiacodeClient(adapter, target.id);

      // Auf nativem Pfad ist client.connect() ein No-Op-äquivalentes Setup
      // (registriert nur Notification-Listener, kein Handshake — siehe
      // client.ts). Auf Web ist Adoption ohnehin nicht möglich, weil eine
      // bestehende GATT-Session zwischen Page-Loads nicht überlebt.
      await client.connect();
      client.startPolling((m) => {
        setMeasurement((prev) => {
          if (!prev) return m;
          const next = { ...prev };
          for (const [key, val] of Object.entries(m)) {
            if (val != null) {
              (next as Record<string, unknown>)[key] = val;
            }
          }
          return next;
        });
      }, pollIntervalMs);

      setDevice(target);
      stateRef.current.device = target;
      stateRef.current.client = client;
      clientRef.current = client;
      setStatus('connected');
    },
    [adapter, clientFactory, pollIntervalMs],
  );

  useEffect(() => {
    const state = stateRef.current;
    return () => {
      const client = state.client;
      state.client = null;
      clientRef.current = null;
      if (client) {
        client.disconnect().catch(() => {
          // best-effort
        });
      }
    };
  }, []);

  return {
    status,
    device,
    measurement,
    error,
    scan,
    connect,
    disconnect,
    adoptExistingConnection,
    clientRef,
  };
}
