'use client';

import { orderBy, where, type QueryConstraint } from 'firebase/firestore';
import { useMemo } from 'react';
import type { TimelineCollection } from '../common/firecallTimeline';
import { FIRECALL_COLLECTION_ID } from '../components/firebase/firestore';
import { useTimelineState } from './timeline/TimelineContext';
import {
  type FirebaseCollectionState,
  useFirebaseCollectionState,
} from './useFirebaseCollection';
import { useFirecallId } from './useFirecall';
import { useHistoryPathSegments } from './useMapEditor';

export interface FirecallRecordsOptions<T> {
  /** Only documents with this value; without a value every document. */
  equals?: { field: 'layer' | 'type'; value?: string };
  /** Leaves out documents without the field, as Firestore does. */
  orderByField?: 'name';
  filterFn?: (element: T) => boolean;
  includeMetadataChanges?: boolean;
}

/**
 * The documents of the current firecall in the state the app shows: live, from
 * a history snapshot, or at the current step of the timeline. Whatever shows
 * elements reads them here, otherwise it mixes today with the past.
 */
export function useFirecallRecordsState<T>(
  collectionName: TimelineCollection,
  {
    equals,
    orderByField,
    filterFn,
    includeMetadataChanges = false,
  }: FirecallRecordsOptions<T> = {},
): FirebaseCollectionState<T> {
  const firecallId = useFirecallId();
  const historyPathSegments = useHistoryPathSegments();
  const replayed = useTimelineState()?.documents[collectionName];
  const field = equals?.field;
  const value = equals?.value;

  const queryConstraints = useMemo(() => {
    const constraints: QueryConstraint[] = [];
    if (field && value) constraints.push(where(field, '==', value));
    if (orderByField) constraints.push(orderBy(orderByField, 'asc'));
    return constraints;
  }, [field, value, orderByField]);

  const live = useFirebaseCollectionState<T>({
    collectionName: FIRECALL_COLLECTION_ID,
    pathSegments: [
      firecallId,
      // Snapshots do not contain locations.
      ...(collectionName === 'location' ? [] : historyPathSegments),
      collectionName,
    ],
    queryConstraints,
    filterFn,
    includeMetadataChanges,
  });

  const past = useMemo(() => {
    if (!replayed) return undefined;
    const records = replayed.filter(
      (doc) =>
        (!field || !value || doc[field] === value) &&
        (!orderByField || doc[orderByField] !== undefined) &&
        (!filterFn || filterFn(doc as T)),
    );
    if (orderByField) {
      records.sort((a, b) => String(a[orderByField]).localeCompare(String(b[orderByField])));
    }
    return { records: records as T[], loading: false, fromCache: false, settled: true };
  }, [replayed, field, value, orderByField, filterFn]);

  return past ?? live;
}

export default function useFirecallRecords<T>(
  collectionName: TimelineCollection,
  options?: FirecallRecordsOptions<T>,
): T[] {
  return useFirecallRecordsState(collectionName, options).records;
}
