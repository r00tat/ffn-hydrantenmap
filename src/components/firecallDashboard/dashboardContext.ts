'use client';

import { createContext, useContext } from 'react';
import type { BlaulichtSmsAlarm } from '../../app/blaulicht-sms/actions';
import type { WidgetSize } from '../../common/firecallDashboard';
import type { Firecall } from '../firebase/firestore';

export interface DashboardContextValue {
  firecall: Firecall & { id: string };
  /** `undefined` while loading or without an alarm. */
  alarms: BlaulichtSmsAlarm[] | undefined;
  canWrite: boolean;
  /** Writes only the given fields; `undefined` clears arrival or departure. */
  patchFirecall: (patch: Partial<Firecall>) => Promise<void>;
}

const DashboardContext = createContext<DashboardContextValue | undefined>(undefined);
export const DashboardProvider = DashboardContext.Provider;

/** Data shared by all widgets of the dashboard. */
export function useDashboard(): DashboardContextValue {
  const value = useContext(DashboardContext);
  if (!value) throw new Error('useDashboard needs a DashboardProvider');
  return value;
}

export interface WidgetSlot {
  /** Where `WidgetActions` go; `null` renders them above the content. */
  actionsElement: HTMLElement | null;
  /** Opens the whole section in place. */
  expand: () => void;
}

const WidgetSlotContext = createContext<WidgetSlot>({
  actionsElement: null,
  expand: () => {},
});
export const WidgetSlotProvider = WidgetSlotContext.Provider;
export const useWidgetSlot = () => useContext(WidgetSlotContext);

export interface WidgetProps {
  /** The size to fill, already including an expanded widget. */
  size: WidgetSize;
}
