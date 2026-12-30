'use client';

import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import Skeleton from '@mui/material/Skeleton';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import { alarmRefreshMs } from '../../common/alarmRefresh';
import {
  isWidgetId,
  largestSize,
  WIDGET_IDS,
  type PlacedWidget,
  type WidgetId,
} from '../../common/firecallDashboard';
import useFirecallAlarms from '../../hooks/useFirecallAlarms';
import useFirecallDashboard from '../../hooks/useFirecallDashboard';
import useFirecallWriteAccess from '../../hooks/useFirecallWriteAccess';
import type { Firecall } from '../firebase/firestore';
import RisikoobjektMatches from '../Objektplan/RisikoobjektMatches';
import EinsatzDetailSection from '../pages/EinsatzDetailSection';
import DashboardEditor from './DashboardEditor';
import DashboardGrid from './DashboardGrid';
import { DashboardProvider } from './dashboardContext';
import FirecallHeader from './FirecallHeader';
import { useDashboardFirecall, usePatchFirecall } from './useDashboardFirecall';
import { useWidgetAvailability, WIDGETS } from './widgetCatalog';
import WidgetErrorBoundary from './WidgetErrorBoundary';
import WidgetFrame from './WidgetFrame';

/** Nobody answers an alarm hours later, and each query costs a server call. */
export const ALARM_POLLING_WINDOW_MS = 3 * 60 * 60_000;

/** Pause before the alarms are loaded again; 0 stops it. */
export function dashboardAlarmRefreshMs(alarmTime: string | undefined, now: number): number {
  const start = alarmTime ? Date.parse(alarmTime) : NaN;
  if (Number.isNaN(start) || now - start > ALARM_POLLING_WINDOW_MS) return 0;
  return alarmRefreshMs(alarmTime, now);
}

const scrollToWidget = (id: string) =>
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

/** The widget of the address (`…/details#kostenersatz-section`) starts open. */
function widgetFromHash(): WidgetId | undefined {
  const id = window.location.hash.slice(1);
  return isWidgetId(id) ? id : undefined;
}

function Dashboard({ firecall }: { firecall: Firecall & { id: string } }) {
  const t = useTranslations('firecallDashboard');
  const canWrite = useFirecallWriteAccess();
  const patchFirecall = usePatchFirecall(firecall.id);
  const alarms = useFirecallAlarms(firecall, {
    refreshMs: (now) => dashboardAlarmRefreshMs(firecall.date, now),
  });
  const isAvailable = useWidgetAvailability(firecall);
  const { layout, editable, save } = useFirecallDashboard();
  const [editing, setEditing] = useState(false);
  const [linked] = useState(widgetFromHash);
  const [expanded, setExpanded] = useState<Record<string, boolean>>(
    linked ? { [linked]: true } : {},
  );
  const setWidgetExpanded = (id: string, value: boolean) =>
    setExpanded((prev) => ({ ...prev, [id]: value }));

  const ready = !!layout;
  // Nobody may miss a plan because the widget is not on the own dashboard.
  const showRiskObjects =
    !!layout && !(isAvailable('riskObjects') && layout.widgets.some((w) => w.id === 'riskObjects'));
  useEffect(() => {
    if (ready && linked) scrollToWidget(linked);
  }, [linked, ready]);

  const context = useMemo(
    () => ({ firecall, alarms, canWrite, patchFirecall }),
    [alarms, canWrite, firecall, patchFirecall],
  );

  const content = () => {
    if (!layout) return <Skeleton variant="rounded" height={260} />;
    if (editing) {
      return (
        <DashboardEditor
          layout={layout}
          isAvailable={isAvailable}
          onCancel={() => setEditing(false)}
          onSave={(template, widgets) => {
            save(template, widgets);
            setEditing(false);
          }}
        />
      );
    }
    const placed = layout.widgets.filter(
      (w): w is PlacedWidget & { id: WidgetId } => isWidgetId(w.id) && isAvailable(w.id),
    );
    const others = WIDGET_IDS.filter(
      (id) =>
        isAvailable(id) &&
        !placed.some((w) => w.id === id) &&
        // Its matches are above the widgets.
        id !== 'riskObjects',
    );
    return (
      <>
        <DashboardGrid>
          {placed.map(({ id, size }) => (
            <WidgetFrame
              key={id}
              id={id}
              title={t(`widgets.${WIDGETS[id].titleKey}`)}
              href={WIDGETS[id].href?.(firecall.id)}
              size={size}
              expanded={expanded[id] === true}
              onExpandedChange={(value) => setWidgetExpanded(id, value)}
              Content={WIDGETS[id].Content}
            />
          ))}
        </DashboardGrid>
        {others.length > 0 && (
          <Typography variant="h6" component="h2" sx={{ mt: 3, mb: 1 }}>
            {t('moreSections')}
          </Typography>
        )}
        {/* Closed sections are not mounted and load nothing. */}
        {others.map((id) => {
          const { Content, titleKey } = WIDGETS[id];
          return (
            <EinsatzDetailSection
              key={id}
              sectionId={id}
              title={t(`widgets.${titleKey}`)}
              expanded={expanded[id] === true}
              onToggle={setWidgetExpanded}
            >
              <WidgetErrorBoundary widget={id}>
                <Content size={largestSize(id)} />
              </WidgetErrorBoundary>
            </EinsatzDetailSection>
          );
        })}
      </>
    );
  };

  return (
    <DashboardProvider value={context}>
      <Box sx={{ p: { xs: 1.5, sm: 3 } }}>
        <FirecallHeader
          onJumpToKostenersatz={
            isAvailable('kostenersatz-section') && !editing
              ? () => {
                  setWidgetExpanded('kostenersatz-section', true);
                  scrollToWidget('kostenersatz-section');
                }
              : undefined
          }
          onCustomize={editable && layout && !editing ? () => setEditing(true) : undefined}
        />
        {showRiskObjects && <RisikoobjektMatches firecall={firecall} />}
        {content()}
      </Box>
    </DashboardProvider>
  );
}

/** Details of a firecall as a dashboard, see docs/einsatz-dashboard.md. */
export default function FirecallDashboard() {
  const t = useTranslations('einsatzDetails');
  const { firecall, notFound } = useDashboardFirecall();
  if (notFound) return <Typography sx={{ m: 2 }}>{t('notFound')}</Typography>;
  if (!firecall) return <CircularProgress sx={{ m: 4 }} />;
  // Another firecall starts anew: open dialogs must not end up in the wrong one.
  return <Dashboard key={firecall.id} firecall={firecall} />;
}
