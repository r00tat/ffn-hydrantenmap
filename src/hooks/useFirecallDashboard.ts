'use client';

import { doc, onSnapshot } from 'firebase/firestore';
import { useCallback, useEffect, useState } from 'react';
import {
  normalizeDashboard,
  toStoredDashboard,
  type DashboardLayout,
  type DashboardTemplateId,
  type PlacedWidget,
} from '../common/firecallDashboard';
import { isFirecallGuest } from '../common/firecallGuest';
import { firestore } from '../components/firebase/firebase';
import { USER_SETTINGS_COLLECTION_ID } from '../components/firebase/firestore';
import { setDocLocal } from '../lib/firestoreClient';
import useFirebaseLogin from './useFirebaseLogin';

const DEFAULT_LAYOUT = normalizeDashboard(undefined);

export interface FirecallDashboard {
  /** `undefined` until the stored layout is known. */
  layout: DashboardLayout | undefined;
  /** Guests of a share link always see the default. */
  editable: boolean;
  save: (template: DashboardTemplateId, widgets: readonly PlacedWidget[]) => void;
}

/**
 * The dashboard layout of the signed-in user from `userSettings/{uid}`: one
 * for all firecalls and devices of the account. Works offline like the menu
 * favorites (`useMenuFavorites`).
 */
export default function useFirecallDashboard(): FirecallDashboard {
  const { uid, isSignedIn, firecall: guestFirecall } = useFirebaseLogin();
  const editable = !!(isSignedIn && uid) && !isFirecallGuest({ firecall: guestFirecall });
  const [state, setState] = useState<{ uid?: string; layout?: DashboardLayout }>({});

  useEffect(() => {
    if (!editable || !uid) return;
    return onSnapshot(
      doc(firestore, USER_SETTINGS_COLLECTION_ID, uid),
      (snapshot) =>
        setState({ uid, layout: normalizeDashboard(snapshot.data()?.firecallDashboard) }),
      (err) => {
        console.error('useFirecallDashboard failed', err);
        setState({ uid, layout: DEFAULT_LAYOUT });
      },
    );
  }, [editable, uid]);

  const save = useCallback(
    (template: DashboardTemplateId, widgets: readonly PlacedWidget[]) => {
      if (!editable || !uid) return;
      const stored = toStoredDashboard(template, widgets);
      setState({ uid, layout: normalizeDashboard(stored) });
      setDocLocal(
        doc(firestore, USER_SETTINGS_COLLECTION_ID, uid),
        { firecallDashboard: stored, updatedAt: new Date().toISOString() },
        // Not `merge: true`: that would keep `widgets` when it is left out.
        { mergeFields: ['firecallDashboard', 'updatedAt'] },
      );
    },
    [editable, uid],
  );

  const layout = !editable ? DEFAULT_LAYOUT : state.uid === uid ? state.layout : undefined;
  return { layout, editable, save };
}
