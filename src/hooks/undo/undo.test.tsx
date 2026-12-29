// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** A tiny Firestore whose writes only ever reach the local cache. */
const fake = vi.hoisted(() => {
  type Data = Record<string, unknown>;
  const docs = new Map<string, Data>();
  const DELETE = { fake: 'deleteField' };
  let counter = 0;
  // Set by a test to let the server take its time, or fail.
  const server: { answer?: Promise<unknown> } = {};
  const path = (parts: unknown[]) =>
    parts
      .map((p) =>
        typeof p === 'string' ? p : ((p as { path?: string })?.path ?? '')
      )
      .filter(Boolean)
      .join('/');
  const never = () => new Promise<never>(() => {});
  const ref = (p: string) => ({ path: p, id: p.split('/').pop() as string });
  const set = (r: { path: string }, data: Data, o?: { merge?: boolean }) => {
    docs.set(r.path, { ...(o?.merge ? docs.get(r.path) : {}), ...data });
    return never();
  };
  const update = (r: { path: string }, data: Data) => {
    const next: Data = { ...docs.get(r.path), ...data };
    for (const [k, v] of Object.entries(next)) if (v === DELETE) delete next[k];
    docs.set(r.path, next);
    return never();
  };
  const find = async (q: { path: string; layer?: string }) => {
    const found = [...docs.entries()]
      .filter(
        ([p, d]) =>
          p.startsWith(`${q.path}/`) &&
          !p.slice(q.path.length + 1).includes('/') &&
          (q.layer === undefined || d.layer === q.layer)
      )
      .map(([p, d]) => ({ id: ref(p).id, ref: ref(p), data: () => d }));
    return { docs: found, empty: found.length === 0 };
  };
  return {
    docs,
    server,
    module: {
      doc: (...parts: unknown[]) =>
        ref(
          parts.length === 1
            ? `${path(parts)}/new-${++counter}`
            : path(parts)
        ),
      collection: (...parts: unknown[]) => ({ path: path(parts) }),
      where: (_f: string, _op: string, layer: string) => ({ layer }),
      query: (c: { path: string }, w: { layer: string }) => ({ ...c, ...w }),
      setDoc: set,
      updateDoc: update,
      addDoc: never,
      deleteDoc: never,
      deleteField: () => DELETE,
      getDocs: async (q: { path: string; layer?: string }) => {
        await server.answer;
        return find(q);
      },
      getDocsFromCache: find,
      // Reads its state when called, like the queue of the SDK.
      getDocFromCache: (r: { path: string }) => {
        const data = docs.get(r.path);
        return Promise.resolve({ exists: () => !!data, data: () => data });
      },
      orderBy: vi.fn(),
      writeBatch: () => {
        const ops: (() => void)[] = [];
        return {
          set: (r: never, d: Data, o?: never) => ops.push(() => set(r, d, o)),
          update: (r: never, d: Data) => ops.push(() => update(r, d)),
          commit: () => {
            ops.forEach((op) => op());
            return never();
          },
        };
      },
    },
  };
});

const derived = vi.hoisted(() => vi.fn());

vi.mock('firebase/firestore', () => fake.module);
vi.mock('../../components/firebase/firebase', () => ({
  firestore: {},
  auth: { currentUser: { email: 'muster@example.com' } },
}));
vi.mock('../../components/inputs/FileUploader', () => ({ uploadFile: vi.fn() }));
vi.mock('../useExport', () => ({
  blobFromBase64String: vi.fn(),
  downloadAttachmentBase64: vi.fn(),
}));
vi.mock('../../app/firebaseAuth', () => ({ firebaseTokenLogin: vi.fn() }));
vi.mock('../auth/ensureFreshAuth', () => ({
  ensureFreshAuth: vi.fn(),
  isAuthError: () => false,
}));
vi.mock('../../components/providers/SnackbarProvider', () => ({
  useSnackbar: () => vi.fn(),
}));
vi.mock('../useFirebaseLogin', () => ({
  default: () => ({ email: 'muster@example.com' }),
}));
vi.mock('../useFirecall', () => ({ useFirecallId: () => 'fc1' }));
vi.mock('../useFirebaseCollection', () => ({ default: () => [] }));
vi.mock('../../components/FirecallItems/elements', () => ({
  getItemClass: (type: string) => ({
    firebaseCollectionName: () => (type === 'layer' ? 'layer' : 'item'),
  }),
}));
vi.mock(
  '../../components/FirecallItems/elements/connection/ensureConnectionDerived',
  () => ({ ensureConnectionDerived: derived })
);

import type { FirecallItem } from '../../components/firebase/firestore';
import copyAndSaveFirecallItems from '../copyLayer';
import useFirecallItemAdd from '../useFirecallItemAdd';
import useFirecallItemUpdate, { type UndoMode } from '../useFirecallItemUpdate';
import { recordItemPatches } from './recordUndo';
import {
  MAX_UNDO_STEPS,
  getUndoSteps,
  newUndoGroup,
  pushUndo,
  resetUndoForTests,
} from './undoStore';
import useUndo from './useUndo';

const USER = 'muster@example.com';
const PATH = 'call/fc1/item/m1';
const marker = { type: 'marker', name: 'Marker 1', lat: 1, lng: 1 };

const steps = () => getUndoSteps('fc1', USER);
const audit = () =>
  [...fake.docs.entries()]
    .filter(([p]) => p.startsWith('call/fc1/auditlog/'))
    .map(([, d]) => d);
const live = (path: string) => {
  const rest = { ...fake.docs.get(path) };
  delete rest.updatedAt;
  delete rest.updatedBy;
  delete rest.datum;
  return rest;
};

function update(mode: UndoMode = 'record') {
  return renderHook(() => useFirecallItemUpdate(mode)).result.current;
}
const item = (data: object) => data as FirecallItem;

async function undo() {
  const { result } = renderHook(() => useUndo());
  let outcome;
  await act(async () => {
    outcome = (await result.current.undo())?.outcome;
  });
  return outcome;
}

/** What a marker drag does: record first, then write synchronously. */
async function drag(lat: number) {
  const recorded = recordItemPatches('fc1', USER, 'move', [
    { id: 'm1', type: 'marker', name: 'Marker 1', patch: { lat } },
  ]);
  fake.docs.set(PATH, { ...fake.docs.get(PATH), lat });
  await recorded;
}

beforeEach(() => {
  fake.docs.clear();
  fake.server.answer = undefined;
  derived.mockReset();
  resetUndoForTests();
  fake.docs.set(PATH, { ...marker });
});

describe('undo', () => {
  it('moves a marker back and logs it, without a step of its own', async () => {
    await drag(2);
    expect(steps()).toHaveLength(1);

    expect(await undo()).toBe('done');

    expect(live(PATH)).toEqual(marker);
    expect(steps()).toHaveLength(0);
    expect(audit()).toEqual([
      expect.objectContaining({
        action: 'update',
        elementId: 'm1',
        user: USER,
        previousValue: expect.objectContaining({ lat: 2 }),
        newValue: expect.objectContaining({ lat: 1 }),
      }),
    ]);
  });

  it('takes several changes back one after the other', async () => {
    await drag(2);
    await update()(item({ ...marker, id: 'm1', lat: 2, name: 'Pumpe' }));
    await drag(3);

    const { result } = renderHook(() => useUndo());
    // Pressed twice in a row, without waiting in between.
    await act(async () => {
      await Promise.all([result.current.undo(), result.current.undo()]);
    });
    expect(live(PATH)).toMatchObject({ lat: 2, name: 'Marker 1' });
    expect(await undo()).toBe('done');
    expect(live(PATH)).toMatchObject(marker);
  });

  it('does not overwrite a foreign change and drops the step', async () => {
    await drag(2);
    fake.docs.set(PATH, { ...fake.docs.get(PATH), name: 'Foreign' });

    expect(await undo()).toBe('changedSince');

    expect(fake.docs.get(PATH)).toMatchObject({ lat: 2, name: 'Foreign' });
    expect(steps()).toHaveLength(0);
    expect(audit()).toHaveLength(0);
  });

  it('deletes a created element softly', async () => {
    const { result } = renderHook(() =>
      useFirecallItemAdd(undefined, { undoable: true })
    );
    const ref = await result.current(item({ type: 'marker', name: 'Neu' }));
    expect(await undo()).toBe('done');
    expect(fake.docs.get(ref.path)).toMatchObject({
      name: 'Neu',
      deleted: true,
    });
    expect(audit().map((a) => a.action)).toEqual(['create', 'delete']);
  });

  it('restores a deleted layer with the elements deleted with it', async () => {
    const layer = { type: 'layer', name: 'Ebene' };
    fake.docs.set('call/fc1/layer/l1', layer);
    fake.docs.set(PATH, { ...marker, layer: 'l1' });
    fake.docs.set('call/fc1/item/m2', { ...marker, layer: 'l1', deleted: true });

    await update()(item({ ...layer, id: 'l1', deleted: true }));
    expect(fake.docs.get(PATH)).toMatchObject({ deletedWithLayer: 'l1' });
    expect(steps()).toHaveLength(1);

    expect(await undo()).toBe('done');
    expect(fake.docs.get('call/fc1/layer/l1')?.deleted).toBe(false);
    expect(live(PATH)).toEqual({ ...marker, layer: 'l1', deleted: false });
    expect(fake.docs.get('call/fc1/item/m2')?.deleted).toBe(true);
  });

  it('keeps a new layer that others have used since', async () => {
    const { result } = renderHook(() =>
      useFirecallItemAdd(undefined, { undoable: true })
    );
    const ref = await result.current(item({ type: 'layer', name: 'Neu' }));
    fake.docs.set('call/fc1/item/x', { ...marker, layer: ref.id });
    expect(await undo()).toBe('layerInUse');
    expect(fake.docs.get(ref.path)?.deleted).toBeUndefined();
  });

  it('takes a multi-selection back as a whole or not at all', async () => {
    const other = 'call/fc1/item/m2';
    fake.docs.set(other, { ...marker, name: 'Marker 2' });
    const move = async () => {
      const recorded = recordItemPatches(
        'fc1',
        USER,
        'move',
        ['m1', 'm2'].map((id) => ({ id, type: 'marker', patch: { lat: 5 } }))
      );
      for (const p of [PATH, other]) {
        fake.docs.set(p, { ...fake.docs.get(p), lat: 5 });
      }
      await recorded;
    };
    await move();
    expect(steps()).toHaveLength(1);
    expect(await undo()).toBe('done');
    expect(live(PATH).lat).toBe(1);
    expect(live(other).lat).toBe(1);

    await move();
    fake.docs.set(other, { ...fake.docs.get(other), lat: 9 });
    expect(await undo()).toBe('changedSince');
    expect(live(PATH).lat).toBe(5);
  });

  it('ignores computed writes, and does not take them for a foreign change', async () => {
    await update()(item({ ...marker, id: 'm1', name: 'Neu' }));
    await update('derived')(item({ ...marker, id: 'm1', name: 'Neu', area: 7 }));
    expect(steps()).toHaveLength(1);
    expect(await undo()).toBe('done');
    expect(live(PATH)).toMatchObject({ name: 'Marker 1', area: 7 });
  });

  it('still notices a foreign change below a computed write', async () => {
    await drag(2);
    const foreign = { ...marker, lat: 2, name: 'Foreign' };
    fake.docs.set(PATH, foreign);
    await update('derived')(item({ ...foreign, id: 'm1', area: 7 }));
    expect(await undo()).toBe('changedSince');
  });

  it('leaves recordings and the assistant off the stack', async () => {
    await update('none')(item({ ...marker, id: 'm1', name: 'Auto' }));
    const { result } = renderHook(() => useFirecallItemAdd());
    await result.current(item({ type: 'marker', name: 'Messpunkt' }));
    expect(steps()).toHaveLength(0);
  });

  it('recalculates the route of a line, but not of one it removes', async () => {
    const line = { type: 'connection', name: 'B', positions: 'p1' };
    fake.docs.set('call/fc1/item/c1', line);
    await update()(item({ ...line, id: 'c1', positions: 'p2' }));
    derived.mockClear();
    await undo();
    expect(derived).toHaveBeenCalledWith(
      'fc1',
      expect.objectContaining({ id: 'c1', positions: 'p1' })
    );
  });

  it('records nothing when the previous state is unknown', async () => {
    await update()(item({ ...marker, id: 'gone' }), item({ lat: 1 }));
    await recordItemPatches('fc1', USER, 'move', [
      { id: 'gone-too', type: 'marker', patch: { lat: 1 } },
    ]);
    expect(steps()).toHaveLength(0);
  });
});

describe('undo while the server is slow', () => {
  const layer = { type: 'layer', name: 'Ebene' };
  const LAYER = 'call/fc1/layer/l1';
  const FREE = 'call/fc1/item/m2';

  /** Holds back every answer of the server until it is resolved. */
  function holdServer() {
    let resolve!: () => void;
    let reject!: (err: Error) => void;
    fake.server.answer = new Promise<void>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    fake.server.answer.catch(() => undefined);
    return { resolve, reject };
  }

  const dragFree = async (lat = 7) => {
    const recorded = recordItemPatches('fc1', USER, 'move', [
      { id: 'm2', type: 'marker', name: 'Marker 2', patch: { lat } },
    ]);
    fake.docs.set(FREE, { ...fake.docs.get(FREE), lat });
    await recorded;
  };

  const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));

  beforeEach(() => {
    fake.docs.set(LAYER, layer);
    fake.docs.set(PATH, { ...marker, layer: 'l1' });
    fake.docs.set(FREE, { ...marker, name: 'Marker 2' });
  });

  it('records a copy without the confirmation of the server', async () => {
    await dragFree();
    await copyAndSaveFirecallItems(
      'fc1',
      item({ ...marker, id: 'm1', layer: 'l1' })
    );
    expect(steps().map((s) => s.kind)).toEqual(['move', 'create']);
    expect(audit()).toEqual([
      expect.objectContaining({
        action: 'create',
        elementName: 'Marker 1 Kopie',
      }),
    ]);

    // The copy goes first, not the move before it.
    expect(await undo()).toBe('done');
    expect(live(FREE).lat).toBe(7);
    expect(
      [...fake.docs.values()].find((d) => d.name === 'Marker 1 Kopie')
    ).toMatchObject({ deleted: true });
  });

  it('keeps a deleted layer below what the user did afterwards', async () => {
    const server = holdServer();
    const deleting = update()(item({ ...layer, id: 'l1', deleted: true }));
    await waitFor(() => expect(steps()).toHaveLength(1));
    await dragFree();
    server.resolve();
    await deleting;

    expect(steps().map((s) => s.kind)).toEqual(['delete', 'move']);
    expect(steps()[0].changes.map((c) => c.id)).toEqual(['l1', 'm1']);
    expect(await undo()).toBe('done');
    expect(live(FREE).lat).toBe(1);
    expect(fake.docs.get(LAYER)?.deleted).toBe(true);
    expect(await undo()).toBe('done');
    expect(fake.docs.get(LAYER)?.deleted).toBe(false);
    expect(fake.docs.get(PATH)?.deleted).toBe(false);
  });

  it('waits with the undo until the elements of the layer are deleted too', async () => {
    const server = holdServer();
    const deleting = update()(item({ ...layer, id: 'l1', deleted: true }));
    await waitFor(() => expect(steps()).toHaveLength(1));
    const { result } = renderHook(() => useUndo());

    const pressed = result.current.undo();
    // An impatient second press must not take back one more action.
    const again = result.current.undo();
    await settle();
    expect(fake.docs.get(LAYER)?.deleted).toBe(true);

    server.resolve();
    await act(async () => {
      await deleting;
      expect((await pressed)?.outcome).toBe('done');
      expect(await again).toBeUndefined();
    });
    expect(fake.docs.get(LAYER)?.deleted).toBe(false);
    expect(fake.docs.get(PATH)?.deleted).toBe(false);
    expect(steps()).toHaveLength(0);
  });

  it('can still take the layer back when its elements could not be read', async () => {
    const server = holdServer();
    const deleting = update()(item({ ...layer, id: 'l1', deleted: true }));
    await waitFor(() => expect(steps()).toHaveLength(1));
    server.reject(new Error('unavailable'));
    await expect(deleting).rejects.toThrow('unavailable');

    expect(audit()).toHaveLength(1);
    expect(await undo()).toBe('done');
    expect(fake.docs.get(LAYER)?.deleted).toBe(false);
  });

  it('keeps the step of a layer whose recalculation fails', async () => {
    const server = holdServer();
    const dataSchema = [
      { key: 'sum', label: 'Sum', type: 'computed', formula: '1 + 1' },
    ];
    const saving = update()(
      item({ ...layer, id: 'l1', name: 'Neu', dataSchema })
    );
    await waitFor(() => expect(steps()).toHaveLength(1));
    server.reject(new Error('unavailable'));
    await expect(saving).rejects.toThrow('unavailable');

    expect(audit()).toHaveLength(1);
    fake.server.answer = undefined;
    expect(await undo()).toBe('done');
    expect(fake.docs.get(LAYER)).toMatchObject({ name: 'Ebene' });
  });

  it('adds nothing to a step that has fallen off the stack', async () => {
    const server = holdServer();
    const deleting = update()(item({ ...layer, id: 'l1', deleted: true }));
    await waitFor(() => expect(steps()).toHaveLength(1));
    for (let i = 0; i < MAX_UNDO_STEPS; i++) await dragFree(10 + i);
    server.resolve();
    await deleting;
    expect(steps()).toHaveLength(MAX_UNDO_STEPS);
    expect(steps().every((s) => s.kind === 'move')).toBe(true);
  });
});

describe('undo stack', () => {
  const push = (type: string, collection = 'item', group?: string) =>
    pushUndo({
      firecallId: 'fc1',
      user: USER,
      kind: 'create',
      group,
      changes: [{ collection, id: 'a', type, name: '', after: { type } }],
    });

  it('excludes diary, business log and other collections', () => {
    push('diary');
    push('gb');
    push('location', 'location');
    expect(steps()).toHaveLength(0);
  });

  it('joins writes of one action', () => {
    const group = newUndoGroup();
    push('marker', 'item', group);
    push('marker', 'item', group);
    expect(steps()).toHaveLength(1);
    expect(steps()[0].changes).toHaveLength(2);
  });

  it('is bounded and kept per firecall and user', async () => {
    for (let i = 0; i < MAX_UNDO_STEPS + 5; i++) push('marker');
    await waitFor(() => expect(steps()).toHaveLength(MAX_UNDO_STEPS));
    expect(getUndoSteps('fc2', USER)).toHaveLength(0);
    expect(getUndoSteps('fc1', 'other@example.com')).toHaveLength(0);
  });
});
