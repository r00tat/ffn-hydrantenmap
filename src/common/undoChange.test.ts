import { describe, expect, it } from 'vitest';
import {
  applyUndoPatch,
  changedSince,
  createUndoChange,
  sameValue,
  undoPatch,
  type DocData,
} from './undoChange';

const change = (before: DocData | undefined, after: DocData, type = 'marker') =>
  createUndoChange({
    collection: 'item',
    id: 'a',
    type,
    name: 'Marker 1',
    before,
    after,
  })!;

describe('createUndoChange', () => {
  it('collects the changed fields without bookkeeping', () => {
    expect(
      change(
        { name: 'A', lat: 1, updatedAt: 'x' },
        { name: 'A', lat: 2, updatedAt: 'y', id: 'a' }
      ).changed
    ).toEqual(['lat']);
  });

  it('ignores a write that changes nothing', () => {
    expect(
      change({ name: 'A', layer: '' }, { name: 'A', deleted: false })
    ).toBeUndefined();
  });
});

describe('sameValue', () => {
  it('does not depend on the key order of maps', () => {
    expect(sameValue({ a: 1, b: [1, 2] }, { b: [1, 2], a: 1 })).toBe(true);
    expect(sameValue({ a: 0 }, { a: false })).toBe(false);
    expect(sameValue(0, undefined)).toBe(false);
  });
});

describe('changedSince', () => {
  const moved = change({ name: 'A', lat: 1 }, { name: 'A', lat: 2 });

  it('accepts the state the write left behind', () => {
    expect(
      changedSince(moved, { name: 'A', lat: 2, updatedAt: 'later' })
    ).toBe(false);
  });

  it('notices a foreign change, also in another field', () => {
    expect(changedSince(moved, { name: 'A', lat: 3 })).toBe(true);
    expect(changedSince(moved, { name: 'B', lat: 2 })).toBe(true);
    expect(changedSince(moved, { name: 'A', lat: 2, deleted: true })).toBe(true);
  });

  it('does not count derived routing and elevation as foreign', () => {
    const line = change(
      { positions: 'p1', distance: 10 },
      { positions: 'p2', distance: 20 },
      'connection'
    );
    expect(
      changedSince(line, {
        positions: 'p2',
        distance: 25,
        routedPositions: 'r2',
        elevationProfile: 'e2',
      })
    ).toBe(false);
    expect(changedSince(line, { positions: 'p3', distance: 20 })).toBe(true);
  });
});

describe('undoPatch', () => {
  it('writes only the changed fields and keeps exact values', () => {
    const fieldData = { nested: [1, 2] };
    const c = change(
      { name: 'A', fieldData, extra: 1 },
      { name: 'A', fieldData: { nested: [3] }, extra: 1, color: 'red' }
    );
    expect(undoPatch(c, c.after)).toEqual({
      set: { fieldData },
      remove: ['color'],
    });
  });

  it('soft-deletes a created element', () => {
    expect(undoPatch(change(undefined, { name: 'A' }), { name: 'A' })).toEqual({
      set: { deleted: true },
      remove: [],
    });
  });

  it('restores a deleted element including the layer mark', () => {
    const c = change(
      { name: 'A' },
      { name: 'A', deleted: true, deletedWithLayer: 'l1' }
    );
    expect(undoPatch(c, c.after)).toEqual({
      set: { deleted: false },
      remove: ['deletedWithLayer'],
    });
  });

  it('takes the route of the previous points back along', () => {
    const c = change(
      { positions: 'p1', distance: 12, routedPositions: 'r1', routedFor: 's1' },
      { positions: 'p2', distance: 20, routedPositions: 'r1', routedFor: 's1' },
      'connection'
    );
    const current = {
      positions: 'p2',
      distance: 25,
      routedPositions: 'r2',
      routedFor: 's2',
      elevationFor: 'e2',
    };
    expect(applyUndoPatch(current, undoPatch(c, current))).toEqual({
      positions: 'p1',
      distance: 12,
      routedPositions: 'r1',
      routedFor: 's1',
    });
  });

  it('leaves newer derived data alone when only the name changed', () => {
    const c = change({ name: 'A' }, { name: 'B' }, 'connection');
    expect(undoPatch(c, { name: 'B', elevationProfile: 'e' })).toEqual({
      set: { name: 'A' },
      remove: [],
    });
  });
});
