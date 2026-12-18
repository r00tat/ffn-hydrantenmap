'use client';

import { useEffect, useRef, useState } from 'react';
import { parseTimestamp } from '../../common/time-format';
import {
  buildZusagenWidgetState,
  emptyZusagenWidgetState,
  isRunningAlarm,
} from '../../common/zusagenWidget';
import useEinteilungRules from '../../hooks/useEinteilungRules';
import useFahrtenbuchPersons from '../../hooks/useFahrtenbuchPersons';
import useFirebaseCollection from '../../hooks/useFirebaseCollection';
import useFirebaseLogin from '../../hooks/useFirebaseLogin';
import { useLastFirecall } from '../../hooks/useFirecall';
import useGroupCrewFunktionen from '../../hooks/useGroupCrewFunktionen';
import {
  getWidgetRegistration,
  onWidgetRegistrationChanged,
  updateZusagenWidget,
} from '../../lib/nativeHomeScreen';
import {
  FIRECALL_COLLECTION_ID,
  FIRECALL_CREW_COLLECTION_ID,
  FIRECALL_ITEMS_COLLECTION_ID,
  type CrewAssignment,
  type FirecallItem,
  type Fzg,
} from '../firebase/firestore';

const isVehicle = (item: FirecallItem) => item?.type === 'vehicle' && item.deleted !== true;

/** Hält den Stand aktuell, solange der Alarm läuft, und übergibt ihn bei jeder Änderung. */
function ZusagenWidgetSender() {
  const firecall = useLastFirecall();
  const { groups, isAuthorized } = useFirebaseLogin();
  // Erst beim Laden des Einsatzes neu gerechnet; das Widget zählt selbst weiter.
  const [now, setNow] = useState(() => Date.now());
  const alarmAt = parseTimestamp(firecall.date)?.valueOf();
  const groupId =
    firecall.id !== 'unknown' && firecall.group && (groups ?? []).includes(firecall.group)
      ? firecall.group
      : undefined;
  const running = !!groupId && firecall.deleted !== true && isRunningAlarm(alarmAt, now);
  const firecallId = running ? firecall.id! : '';

  const crew = useFirebaseCollection<CrewAssignment>({
    collectionName: firecallId ? FIRECALL_COLLECTION_ID : '',
    pathSegments: firecallId ? [firecallId, FIRECALL_CREW_COLLECTION_ID] : [],
  });
  const vehicles = useFirebaseCollection<FirecallItem>({
    collectionName: firecallId ? FIRECALL_COLLECTION_ID : '',
    pathSegments: firecallId ? [firecallId, FIRECALL_ITEMS_COLLECTION_ID] : [],
    filterFn: isVehicle,
  }) as Fzg[];
  const { rules } = useEinteilungRules(running ? groupId : undefined);
  const funktionen = useGroupCrewFunktionen(running ? groupId : undefined);
  const { activePersons } = useFahrtenbuchPersons(running ? groupId : undefined);
  const lastSent = useRef('');

  useEffect(() => {
    // Auch die 24-Stunden-Grenze ohne neue Daten erreichen.
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const generatedAt = Date.now();
    const state = firecallId
      ? buildZusagenWidgetState({
          firecallId,
          firecallName: firecall.name ?? '',
          alarmAt: alarmAt ?? 0,
          canWrite: isAuthorized,
          crew,
          vehicles,
          funktionen,
          rules,
          dispatchOrder: firecall.dispatchOrder,
          personal: activePersons,
          now: generatedAt,
        })
      : emptyZusagenWidgetState(generatedAt);
    // `generatedAt` ändert sich bei jedem Bau; verglichen wird nur der Inhalt.
    const key = JSON.stringify({ ...state, generatedAt: 0 });
    if (key === lastSent.current) return;
    lastSent.current = key;
    updateZusagenWidget(state).catch((error: unknown) => {
      lastSent.current = '';
      console.warn('Zusagen-Widget konnte nicht aktualisiert werden', error);
    });
  }, [
    activePersons,
    alarmAt,
    crew,
    firecall.dispatchOrder,
    firecall.name,
    firecallId,
    funktionen,
    isAuthorized,
    rules,
    vehicles,
  ]);

  return null;
}

/**
 * Hält das Zusagen-Widget aktuell, solange die App offen ist — sofort und
 * ohne Server (docs/startbildschirm.md, „Zusagen-Widget"). Bewusst der
 * **jüngste** Einsatz der Gruppen wie beim Einsatz-Status-Widget, nicht der in
 * der App gewählte; älter als 24 Stunden gilt als „kein laufender Alarm".
 * Abonniert nur, wenn ein Zusagen-Widget auf dem Startbildschirm liegt.
 */
export default function ZusagenWidgetSync() {
  const [hasWidget, setHasWidget] = useState(false);

  useEffect(() => {
    const load = () => {
      void getWidgetRegistration().then((r) => setHasWidget(!!r?.widgets.includes('zusagen')));
    };
    load();
    return onWidgetRegistrationChanged(load);
  }, []);

  return hasWidget ? <ZusagenWidgetSender /> : null;
}
