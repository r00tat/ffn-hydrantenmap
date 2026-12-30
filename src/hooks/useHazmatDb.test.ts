// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const login = vi.hoisted(() => ({ isSignedIn: true, user: { getIdToken: async () => 'token' } }));
vi.mock('./useFirebaseLogin', () => ({ default: () => login }));

import useHazmatDb from './useHazmatDb';

const fetchMock = vi.fn();
const answer = (names: string[]) => ({ ok: true, json: async () => names.map((name) => ({ name })) });
const flush = (ms = 600) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', fetchMock.mockReset());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('useHazmatDb', () => {
  it('is only done once the records belong to the input', async () => {
    fetchMock.mockResolvedValue(answer(['Benzin']));
    const { result, rerender } = renderHook(({ un }) => useHazmatDb(un, ''), {
      initialProps: { un: '' },
    });
    expect(result.current[1]).toBe('idle');
    rerender({ un: '1203' });
    expect(result.current[1]).toBe('searching');
    await flush();
    expect(result.current).toEqual([[{ name: 'Benzin' }], 'done']);
    rerender({ un: '1202' });
    expect(result.current[1]).toBe('searching');
  });

  it('ignores a late answer to an earlier input', async () => {
    let late: (value: unknown) => void = () => {};
    fetchMock.mockReturnValueOnce(new Promise((resolve) => (late = resolve)));
    fetchMock.mockResolvedValueOnce(answer(['Diesel']));
    const { result, rerender } = renderHook(({ un }) => useHazmatDb(un, ''), {
      initialProps: { un: '1203' },
    });
    await flush();
    rerender({ un: '1202' });
    await flush();
    late(answer(['Benzin']));
    await flush();
    expect(result.current).toEqual([[{ name: 'Diesel' }], 'done']);
  });

  it('tells a failure from no match', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    fetchMock.mockResolvedValue({ ok: false, status: 500, json: async () => ({ error: 'x' }) });
    const { result } = renderHook(() => useHazmatDb('1203', ''));
    await flush();
    expect(result.current).toEqual([[], 'failed']);
  });
});
