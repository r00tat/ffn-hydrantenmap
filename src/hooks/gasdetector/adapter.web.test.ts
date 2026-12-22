// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createWebGasDetectorAdapter } from './adapter.web';
import {
  BATTERY_LEVEL_CHAR,
  CHANNEL_ID_DESCRIPTOR,
  CHANNEL_INFO_DESCRIPTOR,
  CHANNEL_STATE_CHAR,
  CHANNEL_VALUE_CHAR,
  DESCRIPTOR_CHANGED_CHAR,
  DEVICE_STATE_CHAR,
  MEASUREMENT_SERVICE,
} from './protocol';
import { GasDetectorStatus, GasReading } from './types';

const view = (...b: number[]) => new DataView(new Uint8Array(b).buffer);
const info = (id: number, gas: string, unit: string) =>
  view(
    id, 0, 0, 0,
    ...new TextEncoder().encode(`${gas}\0` + `1-1-1\0${unit}\0`),
  );

let gattBusy = false;
/** Like the browser: a second operation while one is running is an error. */
async function exclusive<T>(result: () => T): Promise<T> {
  if (gattBusy) throw new Error('GATT operation already in progress.');
  gattBusy = true;
  await Promise.resolve();
  gattBusy = false;
  return result();
}

class FakeChar extends EventTarget {
  value?: DataView;
  readValue = vi.fn(() => exclusive(() => this.current));
  startNotifications = vi.fn(() => exclusive(() => this));
  constructor(
    public current: DataView,
    public descriptors: Record<string, DataView> = {},
  ) {
    super();
  }
  async getDescriptor(uuid: string) {
    return { readValue: () => exclusive(() => this.descriptors[uuid]) };
  }
  notify(data: DataView) {
    this.current = data;
    this.value = data;
    this.dispatchEvent(new Event('characteristicvaluechanged'));
  }
}

function setup() {
  const co = new FakeChar(view(5, 0, 0, 0), {
    [CHANNEL_INFO_DESCRIPTOR]: info(0, 'CO', 'ppm'),
  });
  const ch4 = new FakeChar(view(0xff, 0xff, 0x7f, 0x7f), {
    [CHANNEL_INFO_DESCRIPTOR]: info(1, 'ch4', '%UEG'),
  });
  // Deliberately in another order than the values.
  const ch4State = new FakeChar(view(0, 1), {
    [CHANNEL_ID_DESCRIPTOR]: view(1, 0, 0, 0),
  });
  const coState = new FakeChar(view(0, 0), {
    [CHANNEL_ID_DESCRIPTOR]: view(0, 0, 0, 0),
  });
  const ch4Changed = new FakeChar(view(0, 0), {
    [CHANNEL_ID_DESCRIPTOR]: view(1, 0, 0, 0),
  });
  const single: Record<string, FakeChar> = {
    [DEVICE_STATE_CHAR]: new FakeChar(view(2, 0)),
    [BATTERY_LEVEL_CHAR]: new FakeChar(view(80)),
  };
  const multiple: Record<string, FakeChar[]> = {
    [CHANNEL_VALUE_CHAR]: [co, ch4],
    [CHANNEL_STATE_CHAR]: [ch4State, coState],
    [DESCRIPTOR_CHANGED_CHAR]: [ch4Changed],
  };
  const service = {
    getCharacteristics: async (uuid: string) => multiple[uuid],
    getCharacteristic: async (uuid: string) => {
      if (!single[uuid]) throw new Error('not found');
      return single[uuid];
    },
  };
  const gatt = {
    connected: false,
    connect: vi.fn(async () => {
      gatt.connected = true;
      return { getPrimaryService: async () => service };
    }),
    disconnect: vi.fn(() => {
      gatt.connected = false;
    }),
  };
  const device = Object.assign(new EventTarget(), {
    id: 'dev-1',
    name: 'X-am 2800',
    gatt,
  });
  const requestDevice = vi.fn(async () => device);
  vi.stubGlobal('navigator', { bluetooth: { requestDevice } });

  const readings: GasReading[] = [];
  const statuses: GasDetectorStatus[] = [];
  const adapter = createWebGasDetectorAdapter();
  adapter.subscribe({
    onReading: (r) => readings.push(r),
    onStatus: (s) => statuses.push(s),
  });
  return { adapter, co, ch4, ch4Changed, gatt, device, requestDevice, readings, statuses };
}

async function connected() {
  const s = setup();
  const ref = await s.adapter.requestDevice();
  await s.adapter.connect(ref!);
  return s;
}

describe('web gas detector adapter', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    gattBusy = false;
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('filters by manufacturer, because no service is advertised', async () => {
    const { requestDevice } = await connected();
    expect(requestDevice).toHaveBeenCalledWith(
      expect.objectContaining({
        filters: [
          { manufacturerData: [expect.objectContaining({ companyIdentifier: 0x04bc })] },
        ],
        optionalServices: expect.arrayContaining([MEASUREMENT_SERVICE]),
      }),
    );
  });

  it('reads every channel behind the shared UUID and maps states by id', async () => {
    const { readings, statuses } = await connected();
    expect(statuses).toEqual(['connecting', 'connected']);
    expect(readings.at(-1)).toMatchObject({
      batteryPct: 80,
      deviceWarning: true,
      channels: [
        { id: 0, gas: 'CO', value: 5, state: 0 },
        { id: 1, gas: 'ch4', value: null, state: 0x0100 },
      ],
    });
  });

  it('emits notified values', async () => {
    const { co, readings } = await connected();
    co.notify(view(42, 0, 0, 0));
    expect(readings.at(-1)!.channels[0].value).toBe(42);
  });

  it('hides the number until the changed unit is known', async () => {
    const { ch4, ch4Changed, readings } = await connected();
    ch4.notify(view(90, 0, 0, 0));
    ch4.descriptors[CHANNEL_INFO_DESCRIPTOR] = info(1, 'ch4', 'Vol%');
    ch4.current = view(5, 0, 0, 0);
    ch4Changed.notify(view(0, 0x80));
    expect(readings.at(-1)!.channels[1].value).toBeNull();
    await vi.advanceTimersByTimeAsync(10);
    expect(readings.at(-1)!.channels[1]).toMatchObject({ unit: 'Vol%', value: 5 });
  });

  it('ignores values that arrive before the changed unit is known', async () => {
    const { ch4, ch4Changed, readings } = await connected();
    ch4.descriptors[CHANNEL_INFO_DESCRIPTOR] = info(1, 'ch4', 'Vol%');
    ch4Changed.notify(view(0, 0x80));
    ch4.notify(view(5, 0, 0, 0));
    expect(readings.at(-1)!.channels[1]).toMatchObject({ unit: '%UEG', value: null });
    // A second change while the first is still being read.
    ch4Changed.notify(view(0, 0x80));
    await vi.advanceTimersByTimeAsync(10);
    expect(readings.at(-1)!.channels[1]).toMatchObject({ unit: 'Vol%', value: 5 });
    ch4.notify(view(6, 0, 0, 0));
    expect(readings.at(-1)!.channels[1].value).toBe(6);
  });

  it('confirms silent channels by reading them', async () => {
    const { co, readings } = await connected();
    const before = readings.at(-1)!.channels[0].updatedAt;
    co.current = view(7, 0, 0, 0);
    await vi.advanceTimersByTimeAsync(5_100);
    expect(readings.at(-1)!.channels[0].value).toBe(7);
    expect(readings.at(-1)!.channels[0].updatedAt).toBeGreaterThan(before);
  });

  it('reconnects after a lost link', async () => {
    const { device, gatt, statuses } = await connected();
    gatt.connected = false;
    device.dispatchEvent(new Event('gattserverdisconnected'));
    expect(statuses.at(-1)).toBe('reconnecting');
    await vi.advanceTimersByTimeAsync(1_600);
    expect(gatt.connect).toHaveBeenCalledTimes(2);
    expect(statuses.at(-1)).toBe('connected');
  });

  it('stays disconnected after a deliberate disconnect', async () => {
    const { adapter, device, gatt, statuses } = await connected();
    await adapter.disconnect();
    device.dispatchEvent(new Event('gattserverdisconnected'));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(gatt.connect).toHaveBeenCalledTimes(1);
    expect(statuses.at(-1)).toBe('idle');
  });

  it('returns null when the picker is closed', async () => {
    const { adapter, requestDevice } = setup();
    requestDevice.mockRejectedValueOnce(new DOMException('x', 'NotFoundError'));
    expect(await adapter.requestDevice()).toBeNull();
  });
});
