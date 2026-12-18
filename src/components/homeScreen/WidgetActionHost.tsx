'use client';

import { useCallback, useMemo, type ReactElement } from 'react';
import useAtemschutzWidgetAction from '../Atemschutz/atemschutzWidgetAction';
import { useSnackbar } from '../providers/SnackbarProvider';
import WidgetActionRunner from './WidgetActionRunner';
import useZusagenWidgetAction from './zusagenWidgetAction';

/**
 * Hängt den Runner der Widget-Aufträge mit den Handlern je Widget-Typ ein
 * (docs/startbildschirm.md, „Aufträge vom Widget"). Muss innerhalb von
 * `FirecallProvider` und `SnackbarProvider` stehen: Der Atemschutz-Handler
 * braucht den gewählten Einsatz, und Aufträge über den Rückfall melden sich
 * als Snackbar. Der Zusagen-Handler nimmt den Einsatz aus dem Auftrag.
 */
export default function WidgetActionHost(): ReactElement | null {
  const showSnackbar = useSnackbar();
  const atemschutz = useAtemschutzWidgetAction();
  const zusagen = useZusagenWidgetAction();
  const handlers = useMemo(() => ({ atemschutz, zusagen }), [atemschutz, zusagen]);
  const onMessage = useCallback((text: string) => showSnackbar(text, 'info'), [showSnackbar]);
  return <WidgetActionRunner handlers={handlers} onMessage={onMessage} />;
}
