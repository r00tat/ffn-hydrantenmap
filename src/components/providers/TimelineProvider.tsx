'use client';

import { useTranslations } from 'next-intl';
import { ReactNode, useCallback, useMemo, useRef, useState } from 'react';
import { documentsAt, type Timeline } from '../../common/firecallTimeline';
import { loadTimeline } from '../../hooks/timeline/loadTimeline';
import {
  TimelineControlsContext,
  TimelineStateContext,
} from '../../hooks/timeline/TimelineContext';
import { useFirecallId } from '../../hooks/useFirecall';
import { useSnackbar } from './SnackbarProvider';

interface Replay {
  firecallId: string;
  timeline: Timeline;
  index: number;
}

/** Holds the replay of the firecall, see docs/einsatz-zeitverlauf.md. */
export default function TimelineProvider({ children }: { children: ReactNode }) {
  const t = useTranslations('timeline');
  const firecallId = useFirecallId();
  const showSnackbar = useSnackbar();
  const [stored, setReplay] = useState<Replay>();
  // Another firecall starts live.
  const replay = stored?.firecallId === firecallId ? stored : undefined;
  const active = !!replay;

  // Stopping while it loads, such as by leaving the map, must stay stopped.
  const request = useRef(0);

  const start = useCallback(async () => {
    const current = ++request.current;
    try {
      const timeline = await loadTimeline(firecallId);
      if (current !== request.current) return;
      if (timeline.steps.length === 0) {
        showSnackbar(t('empty'), 'info');
        return;
      }
      // From today's state backwards: the map does not go blank on start.
      setReplay({ firecallId, timeline, index: timeline.steps.length - 1 });
    } catch (err) {
      if (current !== request.current) return;
      console.error('Failed to load the timeline:', err);
      showSnackbar(t('loadFailed'), 'error');
    }
  }, [firecallId, showSnackbar, t]);
  const stop = useCallback(() => {
    request.current++;
    setReplay(undefined);
  }, []);
  const setIndex = useCallback(
    (index: number) => setReplay((prev) => prev && { ...prev, index }),
    [],
  );

  const controls = useMemo(() => ({ active, start, stop }), [active, start, stop]);
  const state = useMemo(() => {
    if (!replay) return undefined;
    const { timeline, index } = replay;
    const step = timeline.steps[index];
    return {
      timeline,
      index,
      step,
      setIndex,
      documents: {
        item: documentsAt(timeline, 'item', step.until),
        layer: documentsAt(timeline, 'layer', step.until),
        location: documentsAt(timeline, 'location', step.until),
      },
    };
  }, [replay, setIndex]);

  return (
    <TimelineControlsContext.Provider value={controls}>
      <TimelineStateContext.Provider value={state}>{children}</TimelineStateContext.Provider>
    </TimelineControlsContext.Provider>
  );
}
