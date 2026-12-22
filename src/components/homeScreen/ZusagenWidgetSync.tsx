'use client';

import { useEffect, useRef, useState } from 'react';
import { parseTimestamp } from '../../common/time-format';
import { buildZusagenWidgetState, emptyZusagenWidgetState } from '../../common/zusagenWidget';
import useEinteilungRules from '../../hooks/useEinteilungRules';
import useFahrtenbuchPersons from '../../hooks/useFahrtenbuchPersons';
import { useFirebaseCollectionState } from '../../hooks/useFirebaseCollection';
import { useGroupFeature } from '../../hooks/useFeature';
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

/** Hält den Stand des jüngsten Einsatzes aktuell und übergibt ihn bei jeder Änderung. */
function ZusagenWidgetSender() {
  const firecall = useLastFirecall();
  const { groups, isAuthorized } = useFirebaseLogin();
  const alarmAt = parseTimestamp(firecall.date)?.valueOf();
  const groupId =
    firecall.id !== 'unknown' && firecall.group && (groups ?? []).includes(firecall.group)
      ? firecall.group
      : undefined;
  // With the assignment module switched off the widget shows its empty state.
  const hasFeature = useGroupFeature(groupId, 'einteilung');
  // Auch ein älterer Einsatz bleibt stehen, bis ein neuer kommt.
  const running = !!groupId && hasFeature && firecall.deleted !== true;
  const firecallId = running ? firecall.id! : '';

  const { records: crew, loading: crewLoading } = useFirebaseCollectionState<CrewAssignment>({
    collectionName: firecallId ? FIRECALL_COLLECTION_ID : '',
    pathSegments: firecallId ? [firecallId, FIRECALL_CREW_COLLECTION_ID] : [],
  });
  const { records: items, loading: vehiclesLoading } = useFirebaseCollectionState<FirecallItem>({
    collectionName: firecallId ? FIRECALL_COLLECTION_ID : '',
    pathSegments: firecallId ? [firecallId, FIRECALL_ITEMS_COLLECTION_ID] : [],
    filterFn: isVehicle,
  });
  const vehicles = items as Fzg[];
  const { rules, loaded: rulesLoaded } = useEinteilungRules(running ? groupId : undefined);
  // Beim Start der App erst senden, wenn alles da ist: Sonst überschriebe ein
  // halber Stand (kein Einsatz, keine Zusagen, keine Regeln) den guten im Widget.
  const loading =
    firecall.id === 'unknown' || (!!firecallId && (crewLoading || vehiclesLoading || !rulesLoaded));
  const funktionen = useGroupCrewFunktionen(running ? groupId : undefined);
  const { activePersons } = useFahrtenbuchPersons(running ? groupId : undefined);
  const lastSent = useRef('');

  useEffect(() => {
    if (loading) return;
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
    loading,
    rules,
    vehicles,
  ]);

  return null;
}

/**
 * Hält das Zusagen-Widget aktuell, solange die App offen ist — sofort und
 * ohne Server (docs/startbildschirm.md, „Zusagen-Widget"). Bewusst der
 * **jüngste** Einsatz der Gruppen wie beim Einsatz-Status-Widget, nicht der in
 * der App gewählte — auch wenn er älter als 24 Stunden ist.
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
