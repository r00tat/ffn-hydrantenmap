// @vitest-environment jsdom
import { act, fireEvent, screen } from '@testing-library/react';
import { useMemo, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TimelineStep } from '../../common/firecallTimeline';
import {
  TimelineControlsContext,
  type TimelineState,
  TimelineStateContext,
} from '../../hooks/timeline/TimelineContext';
import { renderWithIntl } from '../../test-utils/intlRender';

const editor = vi.hoisted(() => ({ historyModeActive: false, selectFirecallItem: vi.fn() }));
vi.mock('../../hooks/useMapEditor', () => ({ default: () => editor }));

const { default: SidebarTimeline } = await import('./SidebarTimeline');

const step = (minute: number, over: Partial<TimelineStep>): TimelineStep => {
  const at = Date.parse(`2026-12-30T10:0${minute}:00.000Z`);
  return { at, until: at, action: 'create', elementType: 'vehicle', ids: ['a'], names: [], ...over };
};
const steps = [
  step(0, { names: ['TLF Weiden'] }),
  step(1, { action: 'move', names: ['A', 'B', 'C', 'D', 'E'], ids: ['a', 'b', 'c', 'd', 'e'] }),
  step(2, { action: 'delete', ids: ['a', 'b'] }),
];

const start = vi.fn(async () => {});
const stop = vi.fn();

function Replay({ initial }: { initial: number }) {
  const [index, setIndex] = useState(initial);
  const state = useMemo(
    () => ({ timeline: { steps }, index, step: steps[index], setIndex }) as unknown as TimelineState,
    [index],
  );
  return (
    <TimelineStateContext.Provider value={state}>
      <SidebarTimeline />
    </TimelineStateContext.Provider>
  );
}

const show = (initial?: number) =>
  renderWithIntl(
    <TimelineControlsContext.Provider value={{ active: initial !== undefined, start, stop }}>
      {initial === undefined ? <SidebarTimeline /> : <Replay initial={initial} />}
    </TimelineControlsContext.Provider>,
  );

describe('SidebarTimeline', () => {
  afterEach(() => {
    vi.useRealTimers();
    editor.historyModeActive = false;
    stop.mockClear();
  });

  it('starts the replay without the selected item, which would show today', async () => {
    show();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Einsatz zurückspielen' }));
    });
    expect(start).toHaveBeenCalled();
    expect(editor.selectFirecallItem).toHaveBeenCalledWith(undefined);
  });

  it('offers nothing inside a history snapshot', () => {
    editor.historyModeActive = true;
    show();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('tells what happened up to the current step', () => {
    show(2);
    expect(screen.getByText('2 × Fahrzeug gelöscht')).toBeVisible();
    expect(screen.getByText('Fahrzeug A, B, C +2 verschoben')).toBeVisible();
    fireEvent.click(screen.getByText('Fahrzeug TLF Weiden hinzugefügt'));
    expect(screen.queryByText('2 × Fahrzeug gelöscht')).toBeNull();
    expect(screen.getByRole('slider')).toHaveValue('0');
  });

  it('plays from the start again and stops at the end', () => {
    vi.useFakeTimers();
    show(2);
    fireEvent.click(screen.getByRole('button', { name: 'Abspielen' }));
    expect(screen.getByRole('slider')).toHaveValue('0');
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByRole('slider')).toHaveValue('1');
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByRole('slider')).toHaveValue('2');
    expect(screen.getByRole('button', { name: 'Abspielen' })).toBeVisible();
  });

  it('ends the replay when the card is closed', () => {
    show(1);
    const card = screen.getByRole('button', { name: 'Einsatz zurückspielen' });
    expect(card).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(card);
    expect(stop).toHaveBeenCalled();
  });

  it('ends the replay when the map is left', () => {
    const { unmount } = show(1);
    expect(stop).not.toHaveBeenCalled();
    unmount();
    expect(stop).toHaveBeenCalled();
  });
});
