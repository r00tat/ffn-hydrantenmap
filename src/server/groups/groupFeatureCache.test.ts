import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { getMock } = vi.hoisted(() => ({ getMock: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('../firebase/admin', () => ({
  firestore: { collection: () => ({ doc: (id: string) => ({ get: () => getMock(id) }) }) },
}));

import {
  getGroupFeatureInfo,
  GROUP_FEATURE_TTL_MS,
  invalidateGroupFeatures,
} from './groupFeatureCache';

beforeEach(() => {
  vi.useFakeTimers();
  invalidateGroupFeatures();
  getMock.mockReset().mockResolvedValue({ data: () => ({ disabledFeatures: ['chat', 'x'] }) });
});
afterEach(() => vi.useRealTimers());

describe('getGroupFeatureInfo', () => {
  it('shares one read within the time limit', async () => {
    const [a, b] = await Promise.all([getGroupFeatureInfo('g'), getGroupFeatureInfo('g')]);
    expect(a.disabledFeatures).toEqual(['chat']);
    expect(b).toBe(a);
    expect(getMock).toHaveBeenCalledTimes(1);
  });

  it('reads again after the time limit and after invalidation', async () => {
    await getGroupFeatureInfo('g');
    vi.advanceTimersByTime(GROUP_FEATURE_TTL_MS + 1);
    await getGroupFeatureInfo('g');
    invalidateGroupFeatures('g');
    await getGroupFeatureInfo('g');
    expect(getMock).toHaveBeenCalledTimes(3);
  });

  it('allows everything on a failed read and does not cache it', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    getMock.mockRejectedValueOnce(new Error('down'));
    expect((await getGroupFeatureInfo('g')).disabledFeatures).toEqual([]);
    expect((await getGroupFeatureInfo('g')).disabledFeatures).toEqual(['chat']);
    log.mockRestore();
  });

  it('allows everything for a missing group document', async () => {
    getMock.mockResolvedValue({ data: () => undefined });
    expect((await getGroupFeatureInfo('g')).disabledFeatures).toEqual([]);
  });
});
