'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { buildAtemschutzHints, buildAtemschutzWidgetState } from '../../common/atemschutzWidget';
import useAtemschutzEinsatzdaten from '../../hooks/useAtemschutzEinsatzdaten';
import useAtemschutzPersonSuggestions from '../../hooks/useAtemschutzPersonSuggestions';
import useFirebaseCollection from '../../hooks/useFirebaseCollection';
import { useFirecall } from '../../hooks/useFirecall';
import useFirecallWriteAccess from '../../hooks/useFirecallWriteAccess';
import {
  getWidgetRegistration,
  onWidgetRegistrationChanged,
  updateAtemschutzHints,
  updateAtemschutzWidget,
} from '../../lib/nativeHomeScreen';
import { istEinheitName, leseEinheit } from '../Atemschutz/einheiten';
import {
  FIRECALL_COLLECTION_ID,
  FIRECALL_ITEMS_COLLECTION_ID,
  type FirecallItem,
} from '../firebase/firestore';

const isUnit = (item: FirecallItem) =>
  (item?.type === 'vehicle' || item?.type === 'tacticalUnit') && item.deleted !== true;

/**
 * Vorschläge für das Popup „Neuer Trupp": dieselben Namen wie der Dialog der
 * Seite, die Feuerwehr des Einsatzes, die Fahrzeuge und Einheiten des Einsatzes
 * und die eigene Einheit dieses Geräts.
 */
function AtemschutzHintsSender({ firecallId }: { firecallId: string }) {
  const firecall = useFirecall();
  const { trupps } = useAtemschutzEinsatzdaten(firecallId);
  const names = useAtemschutzPersonSuggestions(firecall.group, {
    trupps: trupps.protokoll,
    asspLeiter: firecall.asspLeiter,
    asspFuellpersonal: firecall.asspFuellpersonal,
  });
  const units = useFirebaseCollection<FirecallItem>({
    collectionName: FIRECALL_COLLECTION_ID,
    pathSegments: [firecallId, FIRECALL_ITEMS_COLLECTION_ID],
    filterFn: isUnit,
  });
  const unitNames = useMemo(() => units.map((u) => u.name ?? ''), [units]);
  const lastSent = useRef('');

  useEffect(() => {
    const own = leseEinheit();
    const hints = buildAtemschutzHints({
      names,
      feuerwehr: firecall.fw,
      trupps: trupps.protokoll,
      einheiten: unitNames,
      einheit: istEinheitName(own) ? own : undefined,
    });
    const key = JSON.stringify(hints);
    if (key === lastSent.current) return;
    lastSent.current = key;
    updateAtemschutzHints(hints).catch((error: unknown) => {
      lastSent.current = '';
      console.warn('Vorschläge für das Atemschutz-Widget konnten nicht übergeben werden', error);
    });
  }, [firecall.fw, names, trupps.protokoll, unitNames]);

  return null;
}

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

  return hasWidget && firecallId ? (
    <>
      <AtemschutzWidgetSender firecallId={firecallId} />
      <AtemschutzHintsSender firecallId={firecallId} />
    </>
  ) : null;
}
