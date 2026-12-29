// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Data = Record<string, unknown>;

const mocks = vi.hoisted(() => ({
  docs: new Map<string, Record<string, unknown>>(),
  DELETE: { fake: 'deleteField' },
  floods: [] as {
    level: string;
    resolve: (summary: unknown) => void;
  }[],
  audit: vi.fn(),
}));

vi.mock('firebase/firestore', async (importOriginal) => {
  type Ref = { path: string };
  const never = () => new Promise(() => undefined);
  return {
    ...(await importOriginal<typeof import('firebase/firestore')>()),
    doc: (_db: unknown, ...parts: string[]) => ({ path: parts.join('/') }),
    deleteField: () => mocks.DELETE,
    getDocFromCache: async (ref: Ref) => {
      const data = mocks.docs.get(ref.path);
      return { exists: () => !!data, data: () => data };
    },
    setDoc: (ref: Ref, data: Data) => {
      mocks.docs.set(ref.path, { ...data });
      return never();
    },
    // Like the real one: a missing document is not created.
    updateDoc: (ref: Ref, data: Data) => {
      const current = mocks.docs.get(ref.path);
      if (current) {
        mocks.docs.set(
          ref.path,
          Object.fromEntries(
            Object.entries({ ...current, ...data }).filter(
              ([, value]) => value !== mocks.DELETE
            )
          )
        );
      }
      return never();
    },
  };
});
vi.mock('../components/firebase/firebase', () => ({ firestore: {}, auth: {} }));
vi.mock('../app/firebaseAuth', () => ({ firebaseTokenLogin: vi.fn() }));
vi.mock('./auth/ensureFreshAuth', () => ({
  ensureFreshAuth: vi.fn(),
  isAuthError: () => false,
}));
vi.mock('../common/terrain/terrainClient', () => ({
  terrainClient: () => ({
    flood: (_seed: unknown, _height: number, level: string) => ({
      result: new Promise((resolve) => mocks.floods.push({ level, resolve })),
      abort: vi.fn(),
    }),
  }),
}));
vi.mock('../components/providers/SnackbarProvider', () => ({
  useSnackbar: () => vi.fn(),
}));
vi.mock('../components/FirecallItems/elements', () => ({
  getItemClass: () => ({ firebaseCollectionName: () => 'item' }),
}));
vi.mock(
  '../components/FirecallItems/elements/connection/ensureConnectionDerived',
  () => ({ ensureConnectionDerived: vi.fn() })
);
vi.mock('./useFirebaseLogin', () => ({
  default: () => ({ email: 'muster@example.com' }),
}));
vi.mock('./useFirecall', () => ({ useFirecallId: () => 'fc1' }));
vi.mock('./useAuditLog', () => ({ useAuditLog: () => mocks.audit }));

import { AUTO_DETAIL_MAX_M2 } from '../common/terrain/wasserstand';
import { changedSince } from '../common/undoChange';
import type { Wasserstand } from '../components/firebase/firestore';
import { getUndoSteps, pushUndo, resetUndoForTests } from './undo/undoStore';
import useWasserstandLauf from './useWasserstandLauf';

const USER = 'muster@example.com';
const PATH = 'call/fc1/item/w1';
const stored = {
  type: 'wasserstand',
  name: 'Wulka',
  lat: 47.9,
  lng: 16.8,
  wasserBasisHoehe: 115,
  wasserZuschlag: 0.5,
  wasserAbbruch: 'budget',
};
const element = { ...stored, id: 'w1' } as unknown as Wasserstand;

const summary = (levelId: string, areaM2 = AUTO_DETAIL_MAX_M2 + 1) => ({
  baender: [],
  levelId,
  areaM2,
  cells: 10,
  maxDepthM: 1,
  longestAxisM: 5,
  truncated: undefined,
  missingBlocks: 0,
  edgeBlocks: 0,
  toleranzM: 1,
  inselnVerworfen: 0,
});

const current = () => mocks.docs.get(PATH);
const change = (data: Data) => mocks.docs.set(PATH, { ...current(), ...data });

async function begin() {
  const { result } = renderHook(() => useWasserstandLauf());
  await act(async () => {
    void result.current.start(element, 1, 500);
  });
  return result;
}

async function finish(areaM2?: number) {
  const flood = mocks.floods.shift()!;
  await act(async () => {
    flood.resolve(summary(flood.level, areaM2));
    await new Promise((r) => setTimeout(r, 0));
  });
}

beforeEach(() => {
  mocks.docs.clear();
  mocks.floods.length = 0;
  mocks.audit.mockReset();
  resetUndoForTests();
  mocks.docs.set(PATH, { ...stored });
});

describe('useWasserstandLauf', () => {
  it('writes the result and removes values of the last run', async () => {
    const result = await begin();
    await finish();
    expect(result.current.state.phase).toBe('done');
    expect(current()).toMatchObject({
      name: 'Wulka',
      wasserZuschlag: 1,
      wasserRadius: 500,
      wasserStufe: 'overview',
      updatedBy: USER,
    });
    expect(current()).not.toHaveProperty('wasserAbbruch');
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'update',
        elementId: 'w1',
        previousValue: expect.objectContaining({ wasserZuschlag: 0.5 }),
        newValue: expect.objectContaining({ wasserZuschlag: 1 }),
      })
    );
  });

  it('keeps a foreign change made during the run, and leaves it visible to the undo', async () => {
    pushUndo({
      firecallId: 'fc1',
      user: USER,
      kind: 'move',
      changes: [
        {
          collection: 'item',
          id: 'w1',
          type: 'wasserstand',
          name: 'Wulka',
          before: { ...stored, lat: 47 },
          after: stored,
        },
      ],
    });
    await begin();
    change({ name: 'Foreign' });
    await finish();

    expect(current()).toMatchObject({ name: 'Foreign', wasserStufe: 'overview' });
    const [step] = getUndoSteps('fc1', USER);
    expect(changedSince(step.changes[0], current()!)).toBe(true);
    // The computed fields alone would not have counted.
    expect(
      changedSince(step.changes[0], { ...current(), name: 'Wulka' })
    ).toBe(false);
  });

  it.each([
    ['deleted', { deleted: true }],
    ['moved', { lat: 48 }],
    ['given another base height', { wasserBasisHoehe: 120 }],
    ['given another surcharge', { wasserZuschlag: 2 }],
  ])('drops the result of an element %s during the run', async (_n, data) => {
    const result = await begin();
    change(data);
    const before = current();
    // Small enough for the detail run, which must not start either.
    await finish(1);

    expect(current()).toEqual(before);
    expect(mocks.audit).not.toHaveBeenCalled();
    expect(mocks.floods).toHaveLength(0);
    expect(result.current.state).toEqual({ phase: 'aborted', error: 'changed' });
  });

  it('does not bring a missing element back', async () => {
    const result = await begin();
    mocks.docs.delete(PATH);
    await finish();
    expect(current()).toBeUndefined();
    expect(result.current.state.phase).toBe('aborted');
  });

  it('runs in detail on top of its own overview', async () => {
    const result = await begin();
    await finish(1);
    expect(mocks.floods.map((f) => f.level)).toEqual(['detail']);
    await finish(1);
    expect(current()).toMatchObject({ wasserStufe: 'detail' });
    expect(result.current.state.phase).toBe('done');
  });
});
