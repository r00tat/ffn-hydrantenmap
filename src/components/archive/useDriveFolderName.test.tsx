// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const actions = vi.hoisted(() => ({ openArchiveDriveFolder: vi.fn() }));
vi.mock('./archiveActions', () => actions);

import useDriveFolderName from './useDriveFolderName';

describe('useDriveFolderName', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    actions.openArchiveDriveFolder.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it('löst die ID nach kurzer Wartezeit in den Ordnernamen auf', async () => {
    actions.openArchiveDriveFolder.mockResolvedValue({
      ok: true,
      value: { id: 'abc', name: 'Archiv' },
    });
    const { result } = renderHook(() =>
      useDriveFolderName('g1', 'https://drive.google.com/drive/folders/abc'),
    );
    expect(result.current).toEqual({ status: 'loading' });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(actions.openArchiveDriveFolder).toHaveBeenCalledWith('g1', 'abc');
    expect(result.current).toEqual({ status: 'found', id: 'abc', name: 'Archiv' });
  });

  it('meldet den Fehlercode, wenn der Ordner nicht erreichbar ist', async () => {
    actions.openArchiveDriveFolder.mockResolvedValue({ ok: false, code: 'notFound', message: 'x' });
    const { result } = renderHook(() => useDriveFolderName('g1', 'abc'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(result.current).toEqual({ status: 'error', code: 'notFound' });
  });

  it('fragt nicht nach, wenn der Name schon bekannt ist oder das Feld leer ist', async () => {
    const { result, rerender } = renderHook(
      ({ input }) => useDriveFolderName('g1', input, { id: 'abc', name: 'Gewählt' }),
      { initialProps: { input: 'abc' } },
    );
    expect(result.current).toEqual({ status: 'found', id: 'abc', name: 'Gewählt' });
    rerender({ input: '' });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(result.current).toEqual({ status: 'empty' });
    expect(actions.openArchiveDriveFolder).not.toHaveBeenCalled();
  });
});
