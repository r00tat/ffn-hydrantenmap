'use client';

import { useMemo } from 'react';
import {
  FirecallItem,
  Line,
  filterActiveItems,
} from '../components/firebase/firestore';
import useFirecallRecords from './useFirecallRecords';
import { useHistoryPathSegments } from './useMapEditor';

/**
 * Alle Linien des Einsatzes — die Grundlage für die Summe über die
 * Dammabschnitte.
 *
 * Gefiltert wird auf `line` und nicht auf „Dammlinie": Ob der Sandsackrechner an
 * einer Linie läuft, entscheidet `dammSumme`, und dort steht die Regel einmal.
 */
export default function useDammLinien(): Line[] {
  const historyPathSegments = useHistoryPathSegments();

  const firecallItems = useFirecallRecords<FirecallItem>('item', { filterFn: filterActiveItems });

  return useMemo(
    () =>
      (firecallItems?.filter((item) => item?.type === 'line') ?? []) as Line[],
    [firecallItems]
  );
}
