'use client';

import { useMemo } from 'react';
import {
  Connection,
  FirecallItem,
  filterActiveItems,
} from '../components/firebase/firestore';
import useFirecallRecords from './useFirecallRecords';
import { useHistoryPathSegments } from './useMapEditor';

/**
 * Die Leitungen des Einsatzes, neueste zuletzt.
 *
 * Eigener Hook und nicht `useVehicles().otherItems`: Die Seite
 * „Löschwasserversorgung" braucht genau diesen Typ, und über den Namen ist
 * ablesbar, was sie liest.
 */
export default function useConnections(): Connection[] {
  const historyPathSegments = useHistoryPathSegments();

  const firecallItems = useFirecallRecords<FirecallItem>('item', { filterFn: filterActiveItems });

  return useMemo(
    () =>
      (firecallItems?.filter((item) => item?.type === 'connection') ??
        []) as Connection[],
    [firecallItems]
  );
}
