// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildTimeline } from '../../common/firecallTimeline';
import {
  useTimelineControls,
  useTimelineState,
} from '../../hooks/timeline/TimelineContext';

const mocks = vi.hoisted(() => ({
  firecallId: 'a',
  loadTimeline: vi.fn(),
  showSnackbar: vi.fn(),
}));
vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
vi.mock('../../hooks/useFirecall', () => ({ useFirecallId: () => mocks.firecallId }));
vi.mock('../../hooks/timeline/loadTimeline', () => ({ loadTimeline: mocks.loadTimeline }));
vi.mock('./SnackbarProvider', () => ({ useSnackbar: () => mocks.showSnackbar }));

const { default: TimelineProvider } = await import('./TimelineProvider');

const timeline = buildTimeline({
  item: [
    { id: 'one', type: 'marker', created: '2026-12-30T10:00:00.000Z' },
    { id: 'two', type: 'marker', created: '2026-12-30T11:00:00.000Z' },
  ],
  layer: [],
  location: [],
  auditLog: [],
});

const render = () =>
  renderHook(() => ({ controls: useTimelineControls(), state: useTimelineState() }), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <TimelineProvider>{children}</TimelineProvider>
    ),
  });

describe('TimelineProvider', () => {
  beforeEach(() => {
    mocks.firecallId = 'a';
    mocks.showSnackbar.mockClear();
    mocks.loadTimeline.mockReset().mockResolvedValue(timeline);
  });

  it('starts at the latest state and goes back to an earlier one', async () => {
    const { result } = render();
    await act(() => result.current.controls.start());
    expect(result.current.controls.active).toBe(true);
    expect(result.current.state?.documents.item).toHaveLength(2);

    act(() => result.current.state?.setIndex(0));
    expect(result.current.state?.documents.item.map(({ id }) => id)).toEqual(['one']);

    act(() => result.current.controls.stop());
    expect(result.current.state).toBeUndefined();
  });

  it('stays live when it was stopped while loading', async () => {
    let finish = (_: typeof timeline) => {};
    mocks.loadTimeline.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { result } = render();
    const started = result.current.controls.start();
    act(() => result.current.controls.stop());
    await act(async () => {
      finish(timeline);
      await started;
    });
    expect(result.current.controls.active).toBe(false);
  });

  it('shows another firecall live', async () => {
    const { result, rerender } = render();
    await act(() => result.current.controls.start());
    mocks.firecallId = 'b';
    rerender();
    expect(result.current.controls.active).toBe(false);
  });

  it('says so when there is nothing to replay or loading fails', async () => {
    const { result } = render();
    mocks.loadTimeline.mockResolvedValue({ ...timeline, steps: [] });
    await act(() => result.current.controls.start());
    expect(mocks.showSnackbar).toHaveBeenLastCalledWith('empty', 'info');

    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    mocks.loadTimeline.mockRejectedValue(new Error('offline'));
    await act(() => result.current.controls.start());
    expect(mocks.showSnackbar).toHaveBeenLastCalledWith('loadFailed', 'error');
    expect(result.current.controls.active).toBe(false);
  });
});
