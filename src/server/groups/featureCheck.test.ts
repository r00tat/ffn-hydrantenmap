import { beforeEach, describe, expect, it, vi } from 'vitest';

const { info } = vi.hoisted(() => ({ info: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('./groupFeatureCache', () => ({ getGroupFeatureInfo: info }));

import { assertGroupFeature, assertToolFeature, groupHasFeature } from './featureCheck';

beforeEach(() => {
  info.mockReset().mockImplementation(async (id: string) =>
    id === 'off'
      ? { id, disabledFeatures: ['chat', 'ki'], parentId: 'district' }
      : { id, disabledFeatures: [] },
  );
});

describe('featureCheck', () => {
  it('rejects a switched-off module with 403', async () => {
    await expect(assertGroupFeature('off', 'chat')).rejects.toMatchObject({ status: 403 });
    await expect(assertGroupFeature('off', ['chat', 'sybos'])).resolves.toBeUndefined();
    await expect(assertGroupFeature('on', 'chat')).resolves.toBeUndefined();
    await expect(groupHasFeature(undefined, 'chat')).resolves.toBe(true);
  });

  it('rejects a tool only when every own group has it off', async () => {
    await expect(assertToolFeature(['off', 'allUsers'], 'ki')).rejects.toMatchObject({
      status: 403,
    });
    await expect(assertToolFeature(['off', 'district'], 'ki')).resolves.toBeUndefined();
    await expect(assertToolFeature([], 'ki')).resolves.toBeUndefined();
  });
});
