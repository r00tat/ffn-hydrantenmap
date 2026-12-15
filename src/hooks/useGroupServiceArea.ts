'use client';

import { doc, onSnapshot } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { sanitizeServiceArea, type ServiceArea } from '../common/crewProposal/serviceArea';
import { firestore } from '../components/firebase/firebase';
import { GROUP_COLLECTION_ID } from '../components/firebase/firestore';

/**
 * Das Einsatzgebiet einer Gruppe (`einsatzgebiet` am Gruppendokument).
 * `undefined` heißt: nichts gepflegt — dann gilt der Umkreis mit der Vorgabe.
 */
export default function useGroupServiceArea(groupId?: string): ServiceArea | undefined {
  const [loaded, setLoaded] = useState<{ groupId: string; area?: ServiceArea }>();

  useEffect(() => {
    if (!groupId) return;
    return onSnapshot(
      doc(firestore, GROUP_COLLECTION_ID, groupId),
      (snapshot) =>
        setLoaded({ groupId, area: sanitizeServiceArea(snapshot.data()?.einsatzgebiet) }),
      (err) => console.error('useGroupServiceArea failed', err),
    );
  }, [groupId]);

  return groupId && loaded?.groupId === groupId ? loaded.area : undefined;
}
