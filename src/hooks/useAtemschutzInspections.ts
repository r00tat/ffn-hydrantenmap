'use client';

import { doc, onSnapshot, orderBy } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import {
  DEFAULT_INSPECTION_TYPES,
  INSPECTION_COLLECTION_ID,
  INSPECTION_TYPES_DOC,
  type Inspection,
  type InspectionType,
} from '../common/atemschutzInspection';
import { GROUP_CONFIG_COLLECTION_ID } from '../common/groupStammdaten';
import { firestore } from '../components/firebase/firebase';
import { GROUP_COLLECTION_ID } from '../components/firebase/firestore';
import { useFirebaseCollectionState } from './useFirebaseCollection';

const DATE_DESC = [orderBy('date', 'desc')];
const notDeleted = (inspection: Inspection) => !inspection.deleted;

/**
 * All inspections of a group, latest first. Without a limit on purpose: the due
 * list needs the last pressure test of a cylinder, which is years old, and a
 * group records a few dozen inspections a year.
 */
export default function useAtemschutzInspections(groupId?: string): {
  inspections: Inspection[];
  loading: boolean;
} {
  const { records, loading } = useFirebaseCollectionState<Inspection>({
    // An empty name means no subscription (see useAtemschutzFuellungen).
    collectionName: groupId ? GROUP_COLLECTION_ID : '',
    pathSegments: groupId ? [groupId, INSPECTION_COLLECTION_ID] : [],
    queryConstraints: DATE_DESC,
    filterFn: notDeleted,
  });
  return { inspections: records, loading };
}

/** The inspection types of a group; `loaded` is false until the first answer. */
export function useInspectionTypes(groupId?: string): {
  types: InspectionType[];
  loaded: boolean;
} {
  const [state, setState] = useState<{ groupId: string; types: InspectionType[] }>();

  useEffect(() => {
    if (!groupId) return;
    return onSnapshot(
      doc(
        firestore,
        GROUP_COLLECTION_ID,
        groupId,
        GROUP_CONFIG_COLLECTION_ID,
        INSPECTION_TYPES_DOC,
      ),
      (snapshot) =>
        setState({ groupId, types: snapshot.data()?.types ?? DEFAULT_INSPECTION_TYPES }),
      // No fallback to the defaults: saving them would overwrite the group's own types.
      (err) => console.error('useInspectionTypes failed', err),
    );
  }, [groupId]);

  if (!groupId || state?.groupId !== groupId) return { types: [], loaded: false };
  return { types: state.types, loaded: true };
}
