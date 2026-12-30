'use client';

import { deleteField, doc, getDoc } from 'firebase/firestore';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { auditActionForUpdate } from '../../common/auditAction';
import { parseFirecallSectionPath } from '../../common/firecallNavigation';
import { cachedDocData } from '../../hooks/cachedDocData';
import { useAuditLog } from '../../hooks/useAuditLog';
import useFirebaseLogin from '../../hooks/useFirebaseLogin';
import useFirecall from '../../hooks/useFirecall';
import { setDocLocal } from '../../lib/firestoreClient';
import { firestore } from '../firebase/firebase';
import { FIRECALL_COLLECTION_ID, type Firecall } from '../firebase/firestore';

/**
 * The live firecall of the address. The provider falls back to the latest
 * firecall while another one is loading or does not exist; the dashboard must
 * never show, let alone change, that one instead.
 */
export function useDashboardFirecall(): {
  firecall: (Firecall & { id: string }) | undefined;
  notFound: boolean;
} {
  const current = useFirecall();
  const { hasFirebaseUser } = useFirebaseLogin();
  // `/details` has no ID: the current firecall is meant.
  const wanted = parseFirecallSectionPath(usePathname() ?? '')?.firecallId;
  const [missingId, setMissingId] = useState<string>();

  const { id } = current;
  const matches = !!id && id !== 'unknown' && (!wanted || wanted === id);

  useEffect(() => {
    if (matches || !wanted || !hasFirebaseUser) return;
    let cancelled = false;
    getDoc(doc(firestore, FIRECALL_COLLECTION_ID, wanted))
      .then((snap) => snap.exists())
      .catch(() => false)
      .then((exists) => {
        if (!cancelled && !exists) setMissingId(wanted);
      });
    return () => {
      cancelled = true;
    };
  }, [hasFirebaseUser, matches, wanted]);

  return {
    firecall: matches ? { ...current, id } : undefined,
    notFound: !matches && !!wanted && missingId === wanted,
  };
}

/**
 * Times that may be cleared. Not the date: without it the firecall drops out
 * of every list, they are sorted by it.
 */
const CLEARABLE: readonly string[] = ['eintreffen', 'abruecken'];

/** `undefined` clears a time and is left out for any other field. */
function toUpdate(patch: Partial<Firecall>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(patch)
      .filter(([key, value]) => value !== undefined || CLEARABLE.includes(key))
      .map(([key, value]) => [key, value === undefined ? deleteField() : value]),
  );
}

/** Writes only the given fields of a firecall and logs the change. */
export function usePatchFirecall(
  firecallId: string | undefined,
): (patch: Partial<Firecall>) => Promise<void> {
  const { email } = useFirebaseLogin();
  const logChange = useAuditLog();
  return useCallback(
    async (patch) => {
      if (!firecallId) return;
      const ref = doc(firestore, FIRECALL_COLLECTION_ID, firecallId);
      const previous = await cachedDocData(ref);
      const meta = { updatedAt: new Date().toISOString(), updatedBy: email };
      setDocLocal(
        ref,
        { ...toUpdate(patch), ...meta },
        { merge: true },
      );
      const next = { ...previous, ...patch };
      logChange({
        action: auditActionForUpdate(previous, next),
        elementType: 'firecall',
        elementId: firecallId,
        elementName: (next.name as string | undefined) ?? '',
        firecallId,
        ...(previous ? { previousValue: previous } : {}),
        newValue: { ...next, ...meta },
      });
    },
    [email, firecallId, logChange],
  );
}
