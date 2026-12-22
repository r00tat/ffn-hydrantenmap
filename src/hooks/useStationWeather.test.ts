// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import useStationWeather from './useStationWeather';

const HERE = { lat: 47.95, lng: 16.84 };
const json = (body: unknown) => ({ ok: true, json: async () => body });
const metadata = {
  stations: [{ id: '1', name: 'TEST', lat: 47.95, lon: 16.84, is_active: true }],
};
const current = {
  timestamps: ['2026-12-22T13:30+00:00'],
  features: [
    { properties: { station: '1', parameters: { TL: { data: [8.1] }, FF: { data: [3] } } } },
  ],
};
const fetchMock = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('retries after a failure, then polls without sending the position', async () => {
  fetchMock.mockRejectedValueOnce(new Error('offline'));
  fetchMock.mockImplementation(async (url: string) =>
    json(url.endsWith('/metadata') ? metadata : current),
  );
  const { result, rerender } = renderHook(
    ({ enabled }) => useStationWeather(enabled, HERE),
    { initialProps: { enabled: false } },
  );
  expect(fetchMock).not.toHaveBeenCalled();

  rerender({ enabled: true });
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(result.current).toBeNull();

  await act(() => vi.advanceTimersByTimeAsync(60_000));
  expect(result.current).toMatchObject({ temperature: 8.1, windSpeed: 3, humidity: null });
  const calls = fetchMock.mock.calls.length;

  await act(() => vi.advanceTimersByTimeAsync(5 * 60_000));
  expect(fetchMock).toHaveBeenCalledTimes(calls);
  await act(() => vi.advanceTimersByTimeAsync(6 * 60_000));
  expect(fetchMock).toHaveBeenCalledTimes(calls + 1);
  expect(fetchMock.mock.calls.flat().join()).not.toContain('47.95');
});

it('uses the previous timestamp and keeps the weather when values are missing', async () => {
  const answer = (TL: (number | null)[]) => ({
    timestamps: ['2026-12-22T13:20+00:00', '2026-12-22T13:30+00:00'],
    features: [{ properties: { station: '1', parameters: { TL: { data: TL } } } }],
  });
  let data: (number | null)[] = [7, null];
  fetchMock.mockImplementation(async (url: string) =>
    json(url.endsWith('/metadata') ? metadata : answer(data)),
  );
  const { result } = renderHook(() => useStationWeather(true, HERE));
  await act(() => vi.advanceTimersByTimeAsync(0));
  const expected = { temperature: 7, time: Date.parse('2026-12-22T13:20+00:00') };
  expect(result.current).toMatchObject(expected);
  data = [null, null];
  await act(() => vi.advanceTimersByTimeAsync(11 * 60_000));
  expect(result.current).toMatchObject(expected);
});
