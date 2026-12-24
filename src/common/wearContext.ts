import { createGasLayer } from '../hooks/gasdetector/reading';
import type { GasChannelReading } from '../hooks/gasdetector/types';
import { createRadiacodeLayer } from '../hooks/radiacode/layerFactory';
import type { RadiacodeDeviceRef } from '../hooks/radiacode/types';
import type { Firecall, FirecallLayer } from '../components/firebase/firestore';
import { parseTimestamp } from './time-format';

/** What the phone needs to start a measurement for the watch. */
export interface WearDeviceContext {
  deviceLabel: string;
  /**
   * Template of the layer. It is built here and only stored natively, so that
   * fields and heatmap settings of a layer exist in one place. The phone
   * replaces the name when it starts the recording.
   */
  layer: FirecallLayer;
}

/**
 * Everything the phone has to know about the page to serve the watch while the
 * page sleeps (docs/wear-os.md).
 */
export interface WearContext {
  firestoreDb: string;
  creator: string;
  canWrite: boolean;
  firecall: {
    id: string;
    name: string;
    startedAt?: number;
    endedAt?: number;
  };
  radiacode?: WearDeviceContext;
  gas?: WearDeviceContext;
}

export interface WearContextInput {
  firecall: Firecall | undefined;
  firestoreDb: string;
  creator: string;
  canWrite: boolean;
  radiacodeDevice: RadiacodeDeviceRef | null;
  gasDeviceLabel?: string;
  gasChannels?: GasChannelReading[];
}

/** `undefined` without a firecall: the last known one stays on the watch. */
export function buildWearContext({
  firecall,
  firestoreDb,
  creator,
  canWrite,
  radiacodeDevice,
  gasDeviceLabel,
  gasChannels,
}: WearContextInput): WearContext | undefined {
  if (!firecall?.id || firecall.id === 'unknown') return undefined;
  const startedAt = parseTimestamp(firecall.date)?.valueOf();
  const endedAt = parseTimestamp(firecall.abruecken)?.valueOf();
  return {
    firestoreDb,
    creator,
    canWrite,
    firecall: {
      id: firecall.id,
      name: firecall.name ?? '',
      ...(startedAt !== undefined && { startedAt }),
      ...(endedAt !== undefined && { endedAt }),
    },
    ...(radiacodeDevice && {
      radiacode: {
        deviceLabel: `${radiacodeDevice.name} (${radiacodeDevice.serial})`,
        layer: createRadiacodeLayer('Radiacode'),
      },
    }),
    // Without channels the layer would have no fields to show.
    ...(gasDeviceLabel &&
      gasChannels?.length && {
        gas: {
          deviceLabel: gasDeviceLabel,
          layer: createGasLayer('Gasmessung', gasChannels),
        },
      }),
  };
}
