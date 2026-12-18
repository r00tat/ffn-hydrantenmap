'use client';

import { useEffect, useRef, useState } from 'react';
import { buildAtemschutzWidgetState } from '../../common/atemschutzWidget';
import useAtemschutzEinsatzdaten from '../../hooks/useAtemschutzEinsatzdaten';
import { useFirecall } from '../../hooks/useFirecall';
import useFirecallWriteAccess from '../../hooks/useFirecallWriteAccess';
import {
  getWidgetRegistration,
  onWidgetRegistrationChanged,
  updateAtemschutzWidget,
} from '../../lib/nativeHomeScreen';

/** Liest die Trupps und übergibt den Stand bei jeder Änderung ans Plugin. */
function AtemschutzWidgetSender({ firecallId }: { firecallId: string }) {
  const firecall = useFirecall();
  const { trupps } = useAtemschutzEinsatzdaten(firecallId);
  const canWrite = useFirecallWriteAccess();
  const lastSent = useRef('');

  useEffect(() => {
    // Ohne Gerätesatz-Vorgabe, wie am Server — beide Wege liefern dieselben Zeiten.
    const state = buildAtemschutzWidgetState({
      firecallId,
      firecallName: firecall.name ?? '',
      trupps: trupps.protokoll,
      canWrite,
      jetzt: new Date(),
    });
    // `generatedAt` ändert sich bei jedem Bau; verglichen wird nur der Inhalt.
    const key = JSON.stringify({ ...state, generatedAt: 0 });
    if (key === lastSent.current) return;
    lastSent.current = key;
    updateAtemschutzWidget(state).catch((error: unknown) => {
      lastSent.current = '';
      console.warn('Atemschutz-Widget konnte nicht aktualisiert werden', error);
    });
  }, [canWrite, firecall.name, firecallId, trupps.protokoll]);

  return null;
}

/**
 * Hält das Atemschutz-Widget aktuell, solange die App offen ist — sofort und
 * ohne FCM (docs/startbildschirm.md). Abonniert die Trupps nur, wenn ein
 * Atemschutz-Widget auf dem Startbildschirm liegt und ein Einsatz gewählt ist.
 */
export default function AtemschutzWidgetSync() {
  const firecall = useFirecall();
  const firecallId = firecall.id && firecall.id !== 'unknown' ? firecall.id : '';
  const [hasWidget, setHasWidget] = useState(false);

  useEffect(() => {
    const load = () => {
      void getWidgetRegistration().then((r) =>
        setHasWidget(!!r?.widgets.includes('atemschutz')),
      );
    };
    load();
    return onWidgetRegistrationChanged(load);
  }, []);

  return hasWidget && firecallId ? <AtemschutzWidgetSender firecallId={firecallId} /> : null;
}
