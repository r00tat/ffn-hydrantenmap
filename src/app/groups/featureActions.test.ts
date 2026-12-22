import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  user: vi.fn(),
  firecallAuth: vi.fn(),
  permission: vi.fn(),
  set: vi.fn(),
  get: vi.fn(),
  info: vi.fn(),
  invalidate: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    arrayUnion: (v: string) => ({ union: v }),
    arrayRemove: (v: string) => ({ remove: v }),
  },
}));
vi.mock('../auth', () => ({
  actionUserRequired: m.user,
  actionUserAuthorizedForFirecall: m.firecallAuth,
}));
vi.mock('./permissionGuard', () => ({ actionPermissionRequired: m.permission }));
vi.mock('../../server/groups/groupFeatureCache', () => ({
  getGroupFeatureInfo: m.info,
  invalidateGroupFeatures: m.invalidate,
}));
vi.mock('../../server/firebase/admin', () => ({
  firestore: { collection: () => ({ doc: () => ({ set: m.set, get: m.get }) }) },
}));

import type { FeatureId } from '../../common/features';
import { getFirecallDisabledFeatures, setGroupFeatureAction } from './featureActions';

beforeEach(() => {
  Object.values(m).forEach((mock) => mock.mockReset());
  vi.spyOn(console, 'error').mockImplementation(() => {});
  m.permission.mockResolvedValue({ user: { id: 'u' } });
  m.info.mockResolvedValue({ disabledFeatures: ['chat'] });
});

describe('setGroupFeatureAction', () => {
  it('stores only the switched module and drops the cache', async () => {
    const off = await setGroupFeatureAction({ groupId: 'g', feature: 'chat', enabled: false });
    expect(off).toEqual({ success: true });
    expect(m.permission).toHaveBeenCalledWith('g', 'gruppe.manage');
    expect(m.set).toHaveBeenCalledWith(
      expect.objectContaining({ disabledFeatures: { union: 'chat' }, updatedBy: 'u' }),
      { merge: true },
    );
    expect(m.invalidate).toHaveBeenCalledWith('g');

    await setGroupFeatureAction({ groupId: 'g', feature: 'chat', enabled: true });
    expect(m.set.mock.lastCall?.[0]).toMatchObject({ disabledFeatures: { remove: 'chat' } });
  });

  it('writes nothing without the permission or for an unknown module', async () => {
    const unknown = await setGroupFeatureAction({
      groupId: 'g',
      feature: 'x' as FeatureId,
      enabled: false,
    });
    expect(unknown.error).toBe('unknownFeature');
    m.permission.mockRejectedValue(new Error('403'));
    const denied = await setGroupFeatureAction({ groupId: 'g', feature: 'chat', enabled: false });
    expect(denied.error).toBe('saveFailed');
    expect(m.set).not.toHaveBeenCalled();
  });
});

describe('getFirecallDisabledFeatures', () => {
  it('checks the access of a guest', async () => {
    m.user.mockResolvedValue({ user: { id: 'guest' } });
    m.firecallAuth.mockResolvedValue({ group: 'g' });
    await expect(getFirecallDisabledFeatures('fc')).resolves.toEqual(['chat']);
    m.firecallAuth.mockRejectedValue(new Error('403'));
    await expect(getFirecallDisabledFeatures('fc')).rejects.toThrow();
  });

  it('serves a global admin without membership', async () => {
    m.user.mockResolvedValue({ user: { id: 'a', isAdmin: true } });
    m.get.mockResolvedValue({ data: () => ({ group: 'g' }) });
    await expect(getFirecallDisabledFeatures('fc')).resolves.toEqual(['chat']);
    expect(m.firecallAuth).not.toHaveBeenCalled();
  });
});
