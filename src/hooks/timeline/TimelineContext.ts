'use client';

import { createContext, useContext } from 'react';
import type {
  Timeline,
  TimelineCollection,
  TimelineDoc,
  TimelineStep,
} from '../../common/firecallTimeline';

/** Changes only on start and stop, unlike the state below. */
export interface TimelineControls {
  /** The app shows a past state instead of the live one. */
  active: boolean;
  start: () => Promise<void>;
  stop: () => void;
}

export interface TimelineState {
  timeline: Timeline;
  index: number;
  step: TimelineStep;
  setIndex: (index: number) => void;
  /** The documents at the current step, deleted ones included. */
  documents: Record<TimelineCollection, TimelineDoc[]>;
}

export const TimelineControlsContext = createContext<TimelineControls>({
  active: false,
  start: async () => {},
  stop: () => {},
});

export const TimelineStateContext = createContext<TimelineState | undefined>(undefined);

export const useTimelineControls = () => useContext(TimelineControlsContext);

/** The replay, or `undefined` while the app shows the live state. */
export const useTimelineState = () => useContext(TimelineStateContext);
