// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  commit: vi.fn(),
  audit: vi.fn(),
}));

vi.mock('firebase/firestore', async (importOriginal) => ({
  ...(await importOriginal<typeof import('firebase/firestore')>()),
  collection: () => ({}),
  doc: () => ({ id: 'd1' }),
  writeBatch: () => ({ set: vi.fn(), commit: mocks.commit }),
}));
vi.mock('../../../app/firebaseAuth', () => ({ firebaseTokenLogin: vi.fn() }));
vi.mock('../../firebase/firebase', () => ({ firestore: {}, auth: {} }));
vi.mock('../../../hooks/useFirebaseLogin', () => ({
  default: () => ({ email: 'muster@example.com' }),
}));
vi.mock('../../../hooks/useFirecall', () => ({ useFirecallId: () => 'fc1' }));
vi.mock('../../../hooks/useAuditLog', () => ({ logAuditChange: mocks.audit }));

import {
  getUndoSteps,
  resetUndoForTests,
} from '../../../hooks/undo/undoStore';
import { useDrawingProvider } from './DrawingContext';

function sketch() {
  const { result } = renderHook(() => useDrawingProvider());
  act(() => result.current.startDrawing({ name: 'Skizze' }));
  act(() =>
    result.current.commitStroke([
      [47, 16],
      [48, 17],
    ])
  );
  return result;
}

beforeEach(() => {
  mocks.commit.mockReset();
  mocks.audit.mockReset();
  resetUndoForTests();
});

describe('saving a drawing', () => {
  it('does not wait for the confirmation of the server', async () => {
    mocks.commit.mockReturnValue(new Promise(() => undefined));
    const result = sketch();
    await act(async () => {
      void result.current.save();
    });

    expect(getUndoSteps('fc1', 'muster@example.com')).toEqual([
      expect.objectContaining({ kind: 'create' }),
    ]);
    expect(mocks.audit).toHaveBeenCalledTimes(1);
    expect(result.current.isDrawing).toBe(false);
  });

  it('keeps the drawing open when the write is not accepted at all', async () => {
    mocks.commit.mockImplementation(() => {
      throw new Error('invalid data');
    });
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const result = sketch();
    await act(() => result.current.save());
    error.mockRestore();

    expect(result.current.isDrawing).toBe(true);
    expect(result.current.strokes).toHaveLength(1);
    expect(getUndoSteps('fc1', 'muster@example.com')).toHaveLength(0);
  });
});
