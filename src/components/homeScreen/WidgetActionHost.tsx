'use client';

import { useCallback, useMemo, type ReactElement } from 'react';
import useAtemschutzWidgetAction from '../Atemschutz/atemschutzWidgetAction';
import { useSnackbar } from '../providers/SnackbarProvider';
import WidgetActionRunner from './WidgetActionRunner';

/**
 * Hängt den Runner der Widget-Aufträge mit den Handlern je Widget-Typ ein
 * (docs/startbildschirm.md, „Aufträge vom Widget"). Muss innerhalb von
 * `FirecallProvider` und `SnackbarProvider` stehen: Die Handler brauchen den
 * gewählten Einsatz, und Aufträge über den Rückfall melden sich als Snackbar.
 */
export default function WidgetActionHost(): ReactElement | null {
  const showSnackbar = useSnackbar();
  const atemschutz = useAtemschutzWidgetAction();
  const handlers = useMemo(() => ({ atemschutz }), [atemschutz]);
  const onMessage = useCallback((text: string) => showSnackbar(text, 'info'), [showSnackbar]);
  return <WidgetActionRunner handlers={handlers} onMessage={onMessage} />;
}
