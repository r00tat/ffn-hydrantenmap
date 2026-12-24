import { describe, expect, it } from 'vitest';
import type { Firecall } from '../components/firebase/firestore';
import type { GasChannelReading } from '../hooks/gasdetector/types';
import { buildWearContext, WearContextInput } from './wearContext';

const input: WearContextInput = {
  firecall: {
    id: 'fc1',
    name: 'B2 Wohnhausbrand',
    date: '2026-12-24T10:00:00.000Z',
  } as Firecall,
  firestoreDb: 'ffndev',
  creator: 'a@b.at',
  canWrite: true,
  radiacodeDevice: null,
};
const co = {
  id: 1, gas: 'CO', cas: '', unit: 'ppm', value: 5, decimals: 0, state: 0, updatedAt: 0,
} as GasChannelReading;

describe('buildWearContext', () => {
  it('passes the firecall with its times in milliseconds', () => {
    expect(buildWearContext(input)).toEqual({
      firestoreDb: 'ffndev',
      creator: 'a@b.at',
      canWrite: true,
      firecall: {
        id: 'fc1',
        name: 'B2 Wohnhausbrand',
        startedAt: Date.parse('2026-12-24T10:00:00.000Z'),
      },
    });
  });

  it.each([undefined, { id: 'unknown', name: '' } as Firecall])(
    'is empty without a firecall',
    (firecall) => {
      expect(buildWearContext({ ...input, firecall })).toBeUndefined();
    },
  );

  it('adds the layer templates of the known devices', () => {
    const context = buildWearContext({
      ...input,
      radiacodeDevice: { id: 'r', name: 'RC-103', serial: '42' },
      gasDeviceLabel: 'X-am 2800',
      gasChannels: [co],
    });
    expect(context?.radiacode).toMatchObject({
      deviceLabel: 'RC-103 (42)',
      layer: { type: 'layer', layerType: 'radiacode' },
    });
    expect(context?.gas).toMatchObject({
      deviceLabel: 'X-am 2800',
      layer: { layerType: 'gas' },
    });
    expect(context?.gas?.layer.dataSchema?.[0].key).toBe('co_ppm');
  });

  it('offers no gas measurement before the channels are known', () => {
    expect(
      buildWearContext({ ...input, gasDeviceLabel: 'X-am', gasChannels: [] })?.gas,
    ).toBeUndefined();
  });
});
