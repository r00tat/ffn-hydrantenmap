'use client';

import { doc } from 'firebase/firestore';
import { useCallback } from 'react';
import { auditActionForUpdate } from '../../../common/auditAction';
import { cachedDocData } from '../../../hooks/cachedDocData';
import { useAuditLog } from '../../../hooks/useAuditLog';
import useFirebaseLogin from '../../../hooks/useFirebaseLogin';
import { setDocLocal } from '../../../lib/firestoreClient';
import { firestore } from '../../firebase/firebase';
import { FIRECALL_COLLECTION_ID, Firecall } from '../../firebase/firestore';

export default function useFirecallUpdate() {
  const { email } = useFirebaseLogin();
  const logChange = useAuditLog();
  return useCallback(
    async (einsatz: Firecall) => {
      console.info(`update of einsatz ${einsatz.id}: ${JSON.stringify(einsatz)}`);
      const ref = doc(firestore, FIRECALL_COLLECTION_ID, '' + einsatz.id);
      const previous = await cachedDocData(ref);
      const newValue = {
        ...einsatz,
        updatedAt: new Date().toISOString(),
        updatedBy: email,
      };
      setDocLocal(ref, newValue, { merge: true });

      logChange({
        action: auditActionForUpdate(previous, einsatz),
        elementType: 'firecall',
        elementId: einsatz.id || '',
        elementName: einsatz.name || '',
        firecallId: einsatz.id,
        ...(previous ? { previousValue: previous } : {}),
        newValue,
      });
    },
    [email, logChange],
  );
}
