import { beforeEach, describe, expect, it, vi } from 'vitest';

type Data = Record<string, unknown>;

const { store, log, deleteUser, invalidate, failOn } = vi.hoisted(() => ({
  store: new Map<string, Record<string, unknown>>(),
  log: [] as string[],
  deleteUser: vi.fn(),
  invalidate: vi.fn(),
  failOn: { path: '' },
}));

vi.mock('server-only', () => ({}));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { arrayRemove: (value: string) => ({ remove: value }) },
}));
vi.mock('./userSessionCache', () => ({ userSessionCache: { invalidate } }));
vi.mock('../widgets/widgetDevices', () => ({
  WIDGET_DEVICE_COLLECTION_ID: 'widgetDevice',
}));
vi.mock('../firebase/admin', () => {
  const remove = (path: string) => {
    if (path === failOn.path) throw new Error('unavailable');
    log.push(`delete ${path}`);
    store.delete(path);
  };
  const docRef = (path: string) => ({
    path,
    collection: (id: string) => collection(`${path}/${id}`),
    get: async () => ({ exists: store.has(path), data: () => store.get(path) }),
    delete: async () => remove(path),
    update: async (change: { userIds: { remove: string } }) => {
      const data = store.get(path) as { userIds: string[] };
      store.set(path, {
        ...data,
        userIds: data.userIds.filter((id) => id !== change.userIds.remove),
      });
    },
  });
  const docsIn = (prefix: string, match: (data: Data) => boolean) => ({
    docs: [...store.entries()]
      .filter(
        ([path, data]) =>
          path.startsWith(`${prefix}/`) &&
          !path.slice(prefix.length + 1).includes('/') &&
          match(data),
      )
      .map(([path]) => ({ ref: docRef(path) })),
  });
  const collection = (id: string) => ({
    doc: (docId: string) => docRef(`${id}/${docId}`),
    get: async () => docsIn(id, () => true),
    where: (field: string, op: string, value: string) => ({
      get: async () =>
        docsIn(id, (data) =>
          op === 'array-contains'
            ? (data[field] as string[] | undefined)?.includes(value) === true
            : data[field] === value,
        ),
    }),
  });
  return {
    firestore: {
      collection,
      batch: () => {
        const paths: string[] = [];
        return {
          delete: (ref: { path: string }) => paths.push(ref.path),
          commit: async () => paths.forEach(remove),
        };
      },
    },
    firebaseAuth: { deleteUser },
  };
});

import { PASSKEY_COLLECTION_ID } from '../../common/passkey';
import { FAHRTENBUCH_PERSON_COLLECTION_ID } from '../../common/fahrtenbuch';
import {
  GROUP_COLLECTION_ID,
  USER_COLLECTION_ID,
  USER_SETTINGS_COLLECTION_ID,
} from '../../components/firebase/firestore';
import {
  OAUTH_AUTH_CODES_COLLECTION_ID,
  OAUTH_CONSENTS_COLLECTION_ID,
  OAUTH_REFRESH_TOKENS_COLLECTION_ID,
} from '../oauth/types';
import { deleteUserAccount } from './deleteUserAccount';

const PERSON = `${GROUP_COLLECTION_ID}/ffnd/${FAHRTENBUCH_PERSON_COLLECTION_ID}/p1`;

beforeEach(() => {
  store.clear();
  log.length = 0;
  failOn.path = '';
  vi.clearAllMocks();
  deleteUser.mockImplementation(async (uid: string) => {
    log.push(`auth ${uid}`);
  });
  store.set(`${USER_COLLECTION_ID}/me`, { authorized: true });
  store.set(`${USER_COLLECTION_ID}/other`, { authorized: true });
});

describe('deleteUserAccount', () => {
  it('deletes everything that belongs to the account and nothing of others', async () => {
    const owned: [string, string][] = [
      [PASSKEY_COLLECTION_ID, 'uid'],
      ['widgetDevice', 'uid'],
      [OAUTH_REFRESH_TOKENS_COLLECTION_ID, 'userId'],
      [OAUTH_CONSENTS_COLLECTION_ID, 'userId'],
      [OAUTH_AUTH_CODES_COLLECTION_ID, 'userId'],
    ];
    for (const [collection, field] of owned) {
      store.set(`${collection}/mine`, { [field]: 'me' });
      store.set(`${collection}/theirs`, { [field]: 'other' });
    }
    store.set(`${USER_SETTINGS_COLLECTION_ID}/me`, { language: 'de' });

    expect(await deleteUserAccount('me')).toBeUndefined();

    expect([...store.keys()].sort()).toEqual(
      [
        `${USER_COLLECTION_ID}/other`,
        ...owned.map(([collection]) => `${collection}/theirs`),
      ].sort(),
    );
    expect(deleteUser).toHaveBeenCalledExactlyOnceWith('me');
    expect(invalidate).toHaveBeenCalledWith('me');
  });

  it('keeps the personnel entry and removes only the link to the account', async () => {
    store.set(`${GROUP_COLLECTION_ID}/ffnd`, {});
    store.set(PERSON, { name: 'Max Muster', userIds: ['me', 'other'] });

    await deleteUserAccount('me');

    expect(store.get(PERSON)).toEqual({ name: 'Max Muster', userIds: ['other'] });
  });

  it('deletes the sign-in last', async () => {
    await deleteUserAccount('me');
    expect(log.at(-1)).toBe('auth me');
  });

  it('keeps the sign-in when a step before it fails, so the user can retry', async () => {
    store.set(`${PASSKEY_COLLECTION_ID}/mine`, { uid: 'me' });
    failOn.path = `${PASSKEY_COLLECTION_ID}/mine`;

    await expect(deleteUserAccount('me')).rejects.toThrow('unavailable');

    expect(store.has(`${USER_COLLECTION_ID}/me`)).toBe(true);
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it('deletes an account without a user document', async () => {
    store.delete(`${USER_COLLECTION_ID}/me`);
    expect(await deleteUserAccount('me')).toBeUndefined();
    expect(deleteUser).toHaveBeenCalledWith('me');
  });

  it.each([
    ['guest', { authorized: true, firecall: 'fc1' }],
    ['admin', { authorized: true, isAdmin: true }],
  ])('refuses a %s and touches nothing', async (reason, data) => {
    store.set(`${USER_COLLECTION_ID}/me`, data);
    expect(await deleteUserAccount('me')).toBe(reason);
    expect(log).toEqual([]);
  });
});
