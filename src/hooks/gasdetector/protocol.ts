/**
 * Decoder for the GATT profile of Dräger mobile gas detectors (X-am, Pac).
 * Mirrored in Kotlin (`gasdetector/GasProtocol.kt`) for background recording.
 */
const dragerUuid = (short: string) =>
  `04bc${short}-f669-457e-92d0-75f4b06308cd`;

export const DRAEGER_COMPANY_ID = 0x04bc;
/** First payload byte of the advertisement format "part number + serial". */
export const ADVERTISING_FORMAT_ID = 0x0a;

export const DEVICE_STATE_SERVICE = dragerUuid('0101');
export const DEVICE_STATE_CHAR = dragerUuid('0102');
export const MEASUREMENT_SERVICE = dragerUuid('0201');
export const CHANNEL_VALUE_CHAR = dragerUuid('0202');
export const CHANNEL_STATE_CHAR = dragerUuid('0203');
export const CHANNEL_INFO_DESCRIPTOR = dragerUuid('0210');
export const CHANNEL_ID_DESCRIPTOR = dragerUuid('0211');
export const DEVICE_INFO_SERVICE = 0x180a;
export const MODEL_NAME_CHAR = dragerUuid('0001');
export const BATTERY_SERVICE = 0x180f;
export const BATTERY_LEVEL_CHAR = 0x2a19;
export const DESCRIPTOR_CHANGED_CHAR = 0x2a7d;

const INVALID_RAW = 0x7f7fffff;

export function parseMeasurementValue(data: DataView): {
  value: number | null;
  decimals: number;
} {
  const raw = data.getInt32(0, true);
  if (raw === INVALID_RAW) return { value: null, decimals: 0 };
  const exponent = raw >> 24;
  const mantissa = (raw << 8) >> 8;
  // Dividing by a power of ten keeps 209e-1 at 20.9; multiplying by 0.1 does not.
  const value =
    exponent < 0 ? mantissa / 10 ** -exponent : mantissa * 10 ** exponent;
  return { value, decimals: Math.max(0, -exponent) };
}

export function parseChannelId(data: DataView): number {
  return data.getUint32(0, true);
}

export interface ChannelInfo {
  id: number;
  gas: string;
  cas: string;
  unit: string;
}

export function parseChannelInfo(data: DataView): ChannelInfo {
  const id = parseChannelId(data);
  const text = new TextDecoder('ascii').decode(
    new Uint8Array(data.buffer, data.byteOffset + 4, data.byteLength - 4),
  );
  const [gas = '', cas = '', unit = ''] = text
    .split('\0')
    .map((part) => part.trim());
  return { id, gas, cas, unit };
}

export function parseDeviceState(data: DataView): {
  deviceError: boolean;
  deviceWarning: boolean;
} {
  const flags = data.getUint16(0, true);
  return {
    deviceError: (flags & 0x0001) !== 0,
    deviceWarning: (flags & 0x0002) !== 0,
  };
}
