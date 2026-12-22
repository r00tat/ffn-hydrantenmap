import {
  DataSchemaField,
  FcMarker,
  FirecallLayer,
} from '../../components/firebase/firestore';
import { GasChannelReading, GasReading } from './types';

/** After this time without confirmation a value no longer counts as current. */
export const STALE_AFTER_MS = 15_000;

const STATUS_KEY = 'status';
const DEVICE_KEY = 'device';

export type AlarmLevel = 'none' | 'warning' | 'alarm';

// Stored in the measuring point and mirrored in GasReading.kt, hence German
// data and not a translated UI string.
const STATE_LABELS: [mask: number, label: string][] = [
  [0x0003, 'A1'],
  [0x000c, 'A2'],
  [0x0030, 'A3'],
  [0x0040, 'STEL'],
  [0x0080, 'TWA'],
  [0x0100, 'Kanalfehler'],
  [0x0200, 'Kanalwarnung'],
];
const NO_VALUE = 'kein Messwert';

/** A2, A3, STEL, TWA and channel error. */
const ALARM_MASK = 0x01fc;
/** A1 and channel warning. */
const WARNING_MASK = 0x0203;

export function alarmLevel(channel: GasChannelReading): AlarmLevel {
  if (channel.state & ALARM_MASK) return 'alarm';
  if (channel.state & WARNING_MASK) return 'warning';
  return 'none';
}

export function channelLabel(channel: GasChannelReading): string {
  const { gas, id } = channel;
  if (!gas) return `Kanal ${id}`;
  // Some firmwares send formulas in lower case ("ch4").
  return /^[a-z0-9]{1,4}$/.test(gas) ? gas.toUpperCase() : gas;
}

export function displayUnit(unit: string): string {
  return unit === 'mg/m3' ? 'mg/m³' : unit;
}

export function formatChannelValue(channel: GasChannelReading): string {
  return channel.value === null ? '—' : channel.value.toFixed(channel.decimals);
}

export function channelStateLabels(channel: GasChannelReading): string[] {
  return STATE_LABELS.filter(([mask]) => channel.state & mask).map(
    ([, label]) => label,
  );
}

function slug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function unitSlug(unit: string): string {
  const s = slug(unit);
  // Same quantity, named after the language of the device.
  return s === 'lel' || s === 'lie' ? 'ueg' : s;
}

/** Field key per channel, in channel order. */
export function channelFieldKeys(channels: GasChannelReading[]): string[] {
  const used = new Set<string>();
  return channels.map((c) => {
    const gas = slug(c.gas) || `ch${c.id}`;
    // Keys are identifiers in layer formulas and must not start with a digit.
    const base = `${/^\d/.test(gas) ? 'g' : ''}${gas}_${unitSlug(c.unit)}`;
    const key = used.has(base) ? `${base}_${c.id}` : base;
    used.add(key);
    return key;
  });
}

export function statusText(reading: GasReading): string {
  const parts = reading.channels.flatMap((c) => {
    const labels = channelStateLabels(c);
    if (c.value === null) labels.push(NO_VALUE);
    return labels.length ? [`${channelLabel(c)}: ${labels.join(' + ')}`] : [];
  });
  if (reading.deviceError) parts.push('Gerätefehler');
  if (reading.deviceWarning) parts.push('Gerätewarnung');
  return parts.join(', ') || 'OK';
}

export function withoutStaleValues(reading: GasReading, now: number): GasReading {
  return {
    ...reading,
    channels: reading.channels.map((c) =>
      now - c.updatedAt > STALE_AFTER_MS ? { ...c, value: null } : c,
    ),
  };
}

export function gasMarker(
  reading: GasReading,
  position: { lat: number; lng: number },
  layerId: string,
  deviceLabel: string,
): FcMarker {
  const keys = channelFieldKeys(reading.channels);
  const fieldData: Record<string, string | number> = {};
  const names: string[] = [];
  reading.channels.forEach((c, i) => {
    if (c.value === null) return;
    fieldData[keys[i]] = c.value;
    names.push(
      `${channelLabel(c)} ${formatChannelValue(c)} ${displayUnit(c.unit)}`,
    );
  });
  fieldData[STATUS_KEY] = statusText(reading);
  fieldData[DEVICE_KEY] = deviceLabel;
  return {
    type: 'marker',
    name: names.join(' | ') || 'Kein Messwert',
    layer: layerId,
    lat: position.lat,
    lng: position.lng,
    fieldData,
  };
}

function channelFields(channels: GasChannelReading[]): DataSchemaField[] {
  const keys = channelFieldKeys(channels);
  return channels.map((c, i) => ({
    key: keys[i],
    label: channelLabel(c),
    unit: displayUnit(c.unit),
    type: 'number',
  }));
}

const META_FIELDS: DataSchemaField[] = [
  { key: STATUS_KEY, label: 'Status', unit: '', type: 'text' },
  { key: DEVICE_KEY, label: 'Gerät', unit: '', type: 'text' },
];

/** Schema including fields for `channels`, or `null` if nothing is missing. */
export function mergeGasSchema(
  schema: DataSchemaField[] | undefined,
  channels: GasChannelReading[],
): DataSchemaField[] | null {
  const existing = schema ?? [];
  const known = new Set(existing.map((f) => f.key));
  const missing = [...channelFields(channels), ...META_FIELDS].filter(
    (f) => !known.has(f.key),
  );
  return missing.length ? [...existing, ...missing] : null;
}

export function createGasLayer(
  name: string,
  channels: GasChannelReading[],
): FirecallLayer {
  const fields = channelFields(channels);
  // Oxygen is dangerous when low; a "more is worse" color scale would mislead.
  const heatmapField = fields.find((f) => !f.key.startsWith('o2_'));
  return {
    type: 'layer',
    name,
    layerType: 'gas',
    defaultVisible: 'true',
    // With several gases the labels are so wide that they cover the track.
    showLabels: 'false',
    sampleRate: 'normal',
    dataSchema: [...fields, ...META_FIELDS],
    ...(heatmapField && {
      heatmapConfig: {
        enabled: true,
        activeKey: heatmapField.key,
        colorMode: 'auto',
        // IDW stays within the measured values and needs no wind or source,
        // unlike the plume models, which the user can choose afterwards.
        visualizationMode: 'interpolation',
        interpolationAlgorithm: 'idw',
        interpolationRadius: 30,
        interpolationOpacity: 0.6,
      },
    }),
  };
}
