export interface GasDetectorDeviceRef {
  id: string;
  name: string;
}

export interface GasChannelReading {
  /** Channel number reported by the device, stable within a session. */
  id: number;
  /** Gas name as sent by the device, e.g. "ch4" or "H2S". */
  gas: string;
  cas: string;
  /** Unit as sent by the device (ASCII), e.g. "%UEG", "Vol%", "ppm". */
  unit: string;
  /** `null` when the device marks the value as not available. Never treat as 0. */
  value: number | null;
  /** Number of decimals shown on the device display. */
  decimals: number;
  /** Raw flags of the Measurement Channel State characteristic. */
  state: number;
  /** Time of the last confirmed value (ms since epoch). */
  updatedAt: number;
}

export interface GasReading {
  timestamp: number;
  channels: GasChannelReading[];
  batteryPct?: number;
  deviceError: boolean;
  deviceWarning: boolean;
  model?: string;
  serial?: string;
}

/** Why the Android service gave up; trying again needs the user. */
export type GasDetectorFailure = 'pairingFailed' | 'noChannels' | 'notFound';

export type GasDetectorStatus =
  | 'idle'
  | 'scanning'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';
