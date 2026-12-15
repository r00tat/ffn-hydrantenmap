'use client';

import { doc, onSnapshot } from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import {
  EINTEILUNG_DOC_ID,
  sanitizeEinteilungRules,
  type EinteilungRules,
} from '../common/crewProposal/einteilungRules';
import { GROUP_CONFIG_COLLECTION_ID } from '../common/groupStammdaten';
import { firestore } from '../components/firebase/firebase';
import { GROUP_COLLECTION_ID } from '../components/firebase/firestore';
import useFirebaseLogin from './useFirebaseLogin';

/**
 * Die Einteilungsregeln einer Gruppe laufend aus
 * `groups/{id}/groupConfig/einteilung` (docs/einteilung-vorschlag.md).
 * Lesen dürfen Mitglieder; ein Gast oder ein Fehler ergibt keine Regeln.
 * `rules` ist auch ohne Stufe gesetzt, sobald geladen — die Verwaltung braucht
 * den Stand; ob der Vorschlag möglich ist, sagt `rules.stages.length`.
 */
export default function useEinteilungRules(groupId: string | undefined): {
  rules: EinteilungRules | undefined;
  loaded: boolean;
} {
  const { groups, isAdmin, hasFirebaseUser } = useFirebaseLogin();
  const canRead = !!groupId && hasFirebaseUser && (isAdmin || (groups ?? []).includes(groupId));
  const [state, setState] = useState<{ groupId: string; stored: unknown }>();

  useEffect(() => {
    if (!canRead || !groupId) return;
    return onSnapshot(
      doc(firestore, GROUP_COLLECTION_ID, groupId, GROUP_CONFIG_COLLECTION_ID, EINTEILUNG_DOC_ID),
      (snapshot) => setState({ groupId, stored: snapshot.data() }),
      (err) => {
        console.warn(`einteilung rules of ${groupId}`, err);
        setState({ groupId, stored: undefined });
      },
    );
  }, [canRead, groupId]);

  const current = canRead && state?.groupId === groupId ? state : undefined;
  return useMemo(
    () => ({
      rules: current ? sanitizeEinteilungRules(current.stored) : undefined,
      loaded: !!current,
    }),
    [current],
  );
}
