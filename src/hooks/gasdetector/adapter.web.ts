/// <reference types="web-bluetooth" />
import { GasDetectorAdapter, GasDetectorListener } from './adapter';
import {
  ADVERTISING_FORMAT_ID,
  BATTERY_LEVEL_CHAR,
  BATTERY_SERVICE,
  CHANNEL_ID_DESCRIPTOR,
  CHANNEL_INFO_DESCRIPTOR,
  CHANNEL_STATE_CHAR,
  CHANNEL_VALUE_CHAR,
  DESCRIPTOR_CHANGED_CHAR,
  DEVICE_INFO_SERVICE,
  DEVICE_STATE_CHAR,
  DEVICE_STATE_SERVICE,
  DRAEGER_COMPANY_ID,
  MEASUREMENT_SERVICE,
  MODEL_NAME_CHAR,
  parseChannelId,
  parseChannelInfo,
  parseDeviceState,
  parseMeasurementValue,
} from './protocol';
import { GasChannelReading, GasDetectorStatus, GasReading } from './types';

type Characteristic = BluetoothRemoteGATTCharacteristic;

const REFRESH_AFTER_MS = 5_000;
const WATCHDOG_INTERVAL_MS = 2_500;
const RECONNECT_DELAYS_MS = [1_500, 5_000, 15_000, 30_000];

interface Channel {
  reading: GasChannelReading;
  valueChar: Characteristic;
  stateChar?: Characteristic;
  /** Unit changes still being read; until then every number is ambiguous. */
  reloads: number;
}

/** One GATT connection from service discovery until it is lost. */
class WebGasSession {
  private readonly channels = new Map<number, Channel>();
  private readonly device: Partial<GasReading> = {};
  private queue: Promise<unknown> = Promise.resolve();
  private watchdog?: ReturnType<typeof setInterval>;
  private refreshing = false;
  private closed = false;

  constructor(
    private readonly server: BluetoothRemoteGATTServer,
    private readonly onReading: (reading: GasReading) => void,
    private readonly onLost: () => void,
  ) {}

  /** The browser rejects overlapping GATT operations, so run them in a row. */
  private gatt<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.queue.then(operation);
    this.queue = result.catch(() => undefined);
    return result;
  }

  async start(): Promise<void> {
    const service = await this.gatt(() =>
      this.server.getPrimaryService(MEASUREMENT_SERVICE),
    );
    // Every channel uses the same UUIDs: only the plural getter returns all.
    const valueChars = await this.gatt(() =>
      service.getCharacteristics(CHANNEL_VALUE_CHAR),
    );
    for (const valueChar of valueChars) await this.addChannel(valueChar);

    const stateChars = await this.gatt(() =>
      service.getCharacteristics(CHANNEL_STATE_CHAR),
    ).catch(() => [] as Characteristic[]); // optional in the profile
    for (const stateChar of stateChars) await this.addState(stateChar);

    const changedChars = await this.gatt(() =>
      service.getCharacteristics(DESCRIPTOR_CHANGED_CHAR),
    ).catch(() => [] as Characteristic[]);
    for (const changedChar of changedChars) await this.watchInfo(changedChar);

    await this.addDeviceValues();
    this.emit();
    this.watchdog = setInterval(() => void this.refresh(), WATCHDOG_INTERVAL_MS);
  }

  close(): void {
    this.closed = true;
    clearInterval(this.watchdog);
  }

  private async subscribe(
    char: Characteristic,
    handler: (data: DataView) => void,
  ): Promise<void> {
    char.addEventListener('characteristicvaluechanged', () => {
      if (char.value && !this.closed) handler(char.value);
    });
    await this.gatt(() => char.startNotifications());
  }

  private async readChannelInfo(valueChar: Characteristic) {
    const data = await this.gatt(async () =>
      (await valueChar.getDescriptor(CHANNEL_INFO_DESCRIPTOR)).readValue(),
    );
    return parseChannelInfo(data);
  }

  private async channelIdOf(char: Characteristic): Promise<number> {
    const data = await this.gatt(async () =>
      (await char.getDescriptor(CHANNEL_ID_DESCRIPTOR)).readValue(),
    );
    return parseChannelId(data);
  }

  private async addChannel(valueChar: Characteristic): Promise<void> {
    const info = await this.readChannelInfo(valueChar);
    const channel: Channel = {
      valueChar,
      reloads: 0,
      reading: { ...info, value: null, decimals: 0, state: 0, updatedAt: 0 },
    };
    this.channels.set(info.id, channel);
    await this.subscribe(valueChar, (data) => {
      this.setValue(channel, data);
      this.emit();
    });
    this.setValue(channel, await this.gatt(() => valueChar.readValue()));
  }

  private setValue(channel: Channel, data: DataView): void {
    if (channel.reloads > 0) return;
    Object.assign(channel.reading, parseMeasurementValue(data), {
      updatedAt: Date.now(),
    });
  }

  private async addState(stateChar: Characteristic): Promise<void> {
    const channel = this.channels.get(await this.channelIdOf(stateChar));
    if (!channel) return;
    channel.stateChar = stateChar;
    const update = (data: DataView) => {
      channel.reading.state = data.getUint16(0, true);
    };
    await this.subscribe(stateChar, (data) => {
      update(data);
      this.emit();
    });
    update(await this.gatt(() => stateChar.readValue()));
  }

  /** Gas and unit can change while running (PID gas, %LEL to Vol%). */
  private async watchInfo(changedChar: Characteristic): Promise<void> {
    const channel = this.channels.get(await this.channelIdOf(changedChar));
    if (!channel) return;
    await this.subscribe(changedChar, () => {
      // Until the new unit is known the number must not be shown.
      channel.reloads++;
      channel.reading.value = null;
      this.emit();
      void this.reloadChannel(channel).catch(() => this.lose());
    });
  }

  private async reloadChannel(channel: Channel): Promise<void> {
    const info = await this.readChannelInfo(channel.valueChar);
    const data = await this.gatt(() => channel.valueChar.readValue());
    channel.reloads--;
    // Changed again meanwhile: the next reload supplies the matching pair.
    if (channel.reloads > 0) return;
    Object.assign(channel.reading, info);
    this.setValue(channel, data);
    this.emit();
  }

  private async addDeviceValues(): Promise<void> {
    const optional = async (
      service: BluetoothServiceUUID,
      uuid: BluetoothCharacteristicUUID,
      update: (data: DataView) => void,
      notify: boolean,
    ) => {
      try {
        const char = await this.gatt(async () =>
          (await this.server.getPrimaryService(service)).getCharacteristic(uuid),
        );
        update(await this.gatt(() => char.readValue()));
        if (notify) {
          await this.subscribe(char, (data) => {
            update(data);
            this.emit();
          });
        }
      } catch (err) {
        console.warn('[GasDetector] optional value not available', uuid, err);
      }
    };
    await optional(
      DEVICE_STATE_SERVICE,
      DEVICE_STATE_CHAR,
      (d) => Object.assign(this.device, parseDeviceState(d)),
      true,
    );
    await optional(
      BATTERY_SERVICE,
      BATTERY_LEVEL_CHAR,
      (d) => (this.device.batteryPct = d.getUint8(0)),
      true,
    );
    await optional(
      DEVICE_INFO_SERVICE,
      MODEL_NAME_CHAR,
      (d) => {
        this.device.model = new TextDecoder().decode(d).replace(/\0+$/, '');
      },
      false,
    );
  }

  /**
   * A silent channel is either unchanged or cut off. Reading it tells the
   * difference and confirms the value.
   */
  private async refresh(): Promise<void> {
    if (this.refreshing || this.closed) return;
    this.refreshing = true;
    try {
      let changed = false;
      for (const channel of this.channels.values()) {
        if (Date.now() - channel.reading.updatedAt < REFRESH_AFTER_MS) continue;
        const value = await this.gatt(() => channel.valueChar.readValue());
        const { stateChar } = channel;
        if (stateChar) {
          const state = await this.gatt(() => stateChar.readValue());
          channel.reading.state = state.getUint16(0, true);
        }
        this.setValue(channel, value);
        changed = true;
      }
      if (changed) this.emit();
    } catch (err) {
      console.warn('[GasDetector] refresh failed', err);
      this.lose();
    } finally {
      this.refreshing = false;
    }
  }

  private lose(): void {
    if (!this.closed) this.onLost();
  }

  private emit(): void {
    if (this.closed) return;
    this.onReading({
      deviceError: false,
      deviceWarning: false,
      ...this.device,
      timestamp: Date.now(),
      channels: [...this.channels.values()].map((c) => ({ ...c.reading })),
    });
  }
}

export function createWebGasDetectorAdapter(): GasDetectorAdapter {
  const listeners = new Set<GasDetectorListener>();
  const known = new Map<string, BluetoothDevice>();
  let active: BluetoothDevice | null = null;
  let session: WebGasSession | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let attempt = 0;
  // Invalidates everything still in flight after a disconnect or new connect.
  let generation = 0;

  const emitStatus = (status: GasDetectorStatus) =>
    listeners.forEach((l) => l.onStatus(status));

  const open = async (device: BluetoothDevice, gen: number) => {
    const server = await device.gatt?.connect();
    if (!server) throw new Error('GATT-Verbindung fehlgeschlagen');
    const next = new WebGasSession(
      server,
      (reading) => listeners.forEach((l) => l.onReading(reading)),
      () => handleLost(device, gen),
    );
    if (gen !== generation) {
      device.gatt?.disconnect();
      return;
    }
    session = next;
    await next.start();
    if (gen !== generation) return;
    attempt = 0;
    emitStatus('connected');
  };

  const handleLost = (device: BluetoothDevice, gen: number) => {
    if (gen !== generation) return;
    session?.close();
    session = null;
    // A new generation keeps the second report of the same loss
    // (watchdog and disconnect event) from scheduling twice.
    const next = ++generation;
    if (device.gatt?.connected) device.gatt.disconnect();
    emitStatus('reconnecting');
    const delay =
      RECONNECT_DELAYS_MS[Math.min(attempt++, RECONNECT_DELAYS_MS.length - 1)];
    retryTimer = setTimeout(() => {
      open(device, next).catch((err) => {
        console.warn('[GasDetector] reconnect failed', err);
        handleLost(device, next);
      });
    }, delay);
  };

  const stop = () => {
    generation++;
    clearTimeout(retryTimer);
    session?.close();
    session = null;
    const device = active;
    active = null;
    if (device?.gatt?.connected) device.gatt.disconnect();
  };

  return {
    canAutoConnect: false,

    support() {
      return typeof navigator !== 'undefined' && 'bluetooth' in navigator
        ? 'supported'
        : 'unsupported';
    },

    async requestDevice() {
      try {
        const device = await navigator.bluetooth.requestDevice({
          // The advertisement carries no service UUID, only manufacturer data.
          filters: [
            {
              manufacturerData: [
                {
                  companyIdentifier: DRAEGER_COMPANY_ID,
                  dataPrefix: new Uint8Array([ADVERTISING_FORMAT_ID]),
                },
              ],
            },
          ],
          optionalServices: [
            MEASUREMENT_SERVICE,
            DEVICE_STATE_SERVICE,
            DEVICE_INFO_SERVICE,
            BATTERY_SERVICE,
          ],
        });
        if (!known.has(device.id)) {
          known.set(device.id, device);
          device.addEventListener('gattserverdisconnected', () => {
            if (active === device && session) handleLost(device, generation);
          });
        }
        return { id: device.id, name: device.name ?? 'Dräger' };
      } catch (err) {
        if (err instanceof DOMException && err.name === 'NotFoundError') {
          return null; // picker closed
        }
        throw err;
      }
    },

    async connect(ref) {
      const device = known.get(ref.id);
      if (!device) throw new Error('Gerät bitte neu auswählen');
      stop();
      active = device;
      attempt = 0;
      const gen = generation;
      emitStatus('connecting');
      try {
        await open(device, gen);
      } catch (err) {
        if (gen === generation) {
          stop();
          emitStatus('error');
        }
        throw err;
      }
    },

    async disconnect() {
      stop();
      emitStatus('idle');
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    async getActiveDevice() {
      return null;
    },
  };
}
