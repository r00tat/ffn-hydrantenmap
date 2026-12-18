'use client';

import { useEffect } from 'react';
import { parseLaunchAction, stripLaunchAction } from '../../common/launchAction';
import {
  assistantLaunchRequests,
  documentEntryRequests,
} from '../hotkeys/pendingRequest';

/**
 * Führt die Startaktion eines App-Shortcuts oder Widgets aus
 * (`?start=assistant`, `?start=diary`, siehe `common/launchAction.ts`).
 *
 * Nur beim Mount: Shortcuts und Widget laden die Seite über
 * `WebView.loadUrl` neu. Der Parameter verschwindet sofort aus der Adresse,
 * damit ein Neuladen die Aktion nicht wiederholt. Ausgeführt wird sie von
 * dem, der den Auftrag abholt — sobald Einsatz und Rechte geladen sind.
 */
export default function LaunchActions() {
  useEffect(() => {
    const action = parseLaunchAction(window.location.search);
    if (!action) return;
    const { pathname, search, hash } = window.location;
    window.history.replaceState(
      window.history.state,
      '',
      stripLaunchAction(`${pathname}${search}${hash}`),
    );
    if (action === 'assistant') assistantLaunchRequests.request(true);
    if (action === 'diary') documentEntryRequests.request('diary');
  }, []);

  return null;
}
