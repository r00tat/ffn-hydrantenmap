'use client';

import { useMemo } from 'react';
import {
  FirecallItem,
  Wasserstand,
  filterActiveItems,
} from '../components/firebase/firestore';
import useFirecallRecords from './useFirecallRecords';
import { useHistoryPathSegments } from './useMapEditor';

/**
 * Die Wasserstands-Szenarien des Einsatzes.
 *
 * Vorbild `useDammLinien`: gefiltert wird auf den Typ, alles weitere
 * entscheiden die Rechenfunktionen — damit die Regel einmal im Haus steht.
 */
export default function useWasserstandSzenarien(): Wasserstand[] {
  const historyPathSegments = useHistoryPathSegments();

  const firecallItems = useFirecallRecords<FirecallItem>('item', { filterFn: filterActiveItems });

  return useMemo(
    () =>
      (firecallItems?.filter((item) => item?.type === 'wasserstand') ??
        []) as Wasserstand[],
    [firecallItems]
  );
}
