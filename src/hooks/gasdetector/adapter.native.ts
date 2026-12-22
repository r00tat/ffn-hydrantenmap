import { BleClient } from '@capacitor-community/bluetooth-le';
import { ensureBluetooth, ensureMeasurementNotifications } from '../../lib/permissions';
import { GasDetectorAdapter } from './adapter';
import {
  GasDetector,
  isGasDetectorPluginAvailable,
  NativeGasConnectionState,
  NativeGasReading,
  removeWhenReady,
} from './plugin';
import { ADVERTISING_FORMAT_ID, DRAEGER_COMPANY_ID } from './protocol';
import { GasDetectorStatus, GasReading } from './types';

const STATUS: Record<NativeGasConnectionState, GasDetectorStatus> = {
  connecting: 'connecting',
  connected: 'connected',
  reconnecting: 'reconnecting',
  disconnected: 'idle',
};

export function fromNativeReading(reading: NativeGasReading): GasReading {
  return {
    ...reading,
    channels: reading.channels.map((c) => ({ ...c, value: c.value ?? null })),
  };
}

/**
 * The generic BLE plugin only supplies the device picker. It addresses
 * characteristics by UUID alone and would only ever reach the first gas
 * channel, so the connection itself lives in the `GasDetector` plugin.
 */
export const nativeGasDetectorAdapter: GasDetectorAdapter = {
  canAutoConnect: true,

  support() {
    return isGasDetectorPluginAvailable() ? 'supported' : 'appOutdated';
  },

  async requestDevice() {
    if (!(await ensureBluetooth())) {
      throw new Error('Bluetooth-Berechtigung erforderlich');
    }
    await BleClient.initialize({ androidNeverForLocation: true });
    try {
      const device = await BleClient.requestDevice({
        manufacturerData: [
          {
            companyIdentifier: DRAEGER_COMPANY_ID,
            dataPrefix: new Uint8Array([ADVERTISING_FORMAT_ID]),
          },
        ],
      });
      return { id: device.deviceId, name: device.name ?? 'Dräger' };
    } catch (err) {
      if (err instanceof Error && /cancel/i.test(err.message)) return null;
      throw err;
    }
  },

  async connect(device) {
    if (!(await ensureBluetooth())) {
      throw new Error('Bluetooth-Berechtigung erforderlich');
    }
    if (!(await ensureMeasurementNotifications())) {
      throw new Error(
        'Mitteilungen erforderlich für die Gasmessung im Hintergrund',
      );
    }
    await GasDetector.connect({
      deviceAddress: device.id,
      deviceName: device.name,
    });
  },

  async disconnect() {
    await GasDetector.disconnect();
  },

  subscribe(listener) {
    if (!isGasDetectorPluginAvailable()) return () => {};
    const removeReading = removeWhenReady(
      GasDetector.addListener('reading', (r) =>
        listener.onReading(fromNativeReading(r)),
      ),
    );
    const removeState = removeWhenReady(
      GasDetector.addListener('connectionState', ({ state, failure }) =>
        listener.onStatus(STATUS[state], failure),
      ),
    );
    // The service may have been running before the page was (re)loaded.
    GasDetector.getState()
      .then(({ state, reading }) => {
        listener.onStatus(STATUS[state]);
        if (reading) listener.onReading(fromNativeReading(reading));
      })
      .catch((err) => console.warn('[GasDetector] getState failed', err));
    return () => {
      removeReading();
      removeState();
    };
  },

  async getActiveDevice() {
    if (!isGasDetectorPluginAvailable()) return null;
    const { deviceAddress, deviceName } = await GasDetector.getState();
    return deviceAddress
      ? { id: deviceAddress, name: deviceName ?? 'Dräger' }
      : null;
  },
};
