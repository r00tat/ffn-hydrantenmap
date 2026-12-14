'use client';

import { doc, onSnapshot } from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import {
  CREW_FUNKTIONEN_DOC_ID,
  CrewFunktionDef,
  resolveCrewFunktionen,
} from '../common/crewFunktionen';
import { GROUP_CONFIG_COLLECTION_ID } from '../common/groupStammdaten';
import { firestore } from '../components/firebase/firebase';
import { GROUP_COLLECTION_ID } from '../components/firebase/firestore';
import useFirebaseLogin from './useFirebaseLogin';

/**
 * Die Funktionen einer Gruppe laufend aus
 * `groups/{id}/groupConfig/crewFunktionen`. Lesen dürfen Mitglieder; ein
 * Gast, ein Fehler oder ein fehlendes Dokument ergibt die Vorgaben.
 */
export default function useGroupCrewFunktionen(groupId: string | undefined): CrewFunktionDef[] {
  const { groups, isAdmin, hasFirebaseUser } = useFirebaseLogin();
  const canRead = !!groupId && hasFirebaseUser && (isAdmin || (groups ?? []).includes(groupId));
  const [state, setState] = useState<{ groupId: string; stored: unknown }>();

  useEffect(() => {
    if (!canRead || !groupId) return;
    return onSnapshot(
      doc(firestore, GROUP_COLLECTION_ID, groupId, GROUP_CONFIG_COLLECTION_ID, CREW_FUNKTIONEN_DOC_ID),
      (snapshot) => setState({ groupId, stored: snapshot.data() }),
      (err) => console.warn(`crew functions of ${groupId}`, err),
    );
  }, [canRead, groupId]);

  const stored = canRead && state?.groupId === groupId ? state.stored : undefined;
  return useMemo(() => resolveCrewFunktionen(stored), [stored]);
}
