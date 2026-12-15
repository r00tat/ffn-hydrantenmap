import { useMemo } from 'react';
import {
  FIRECALL_COLLECTION_ID,
  FIRECALL_ITEMS_COLLECTION_ID,
  FirecallItem,
  Fzg,
  NON_DISPLAYABLE_ITEMS,
  Rohr,
  TacticalUnit,
  filterActiveItems,
} from '../components/firebase/firestore';
import { useFirebaseCollectionState } from './useFirebaseCollection';
import { useFirecallId } from './useFirecall';
import { useHistoryPathSegments } from './useMapEditor';

export interface UseVehiclesOptions {
  /**
   * Auch Metadaten-Änderungen abonnieren, damit `synced` nach dem Abgleich mit
   * dem Server auf `true` wechselt. Nur wer darauf wartet, braucht das — etwa
   * die Einteilung, bevor sie selbst Fahrzeuge aktiviert.
   */
  trackSync?: boolean;
}

export default function useVehicles({ trackSync = false }: UseVehiclesOptions = {}) {
  const firecallId = useFirecallId();
  // console.info(`firecall id ${firecallId}`);
  const historyPathSegments = useHistoryPathSegments();

  const {
    records: firecallItems,
    loading,
    fromCache,
  } = useFirebaseCollectionState<FirecallItem>({
    collectionName: FIRECALL_COLLECTION_ID,
    pathSegments: [
      firecallId,
      ...historyPathSegments,
      FIRECALL_ITEMS_COLLECTION_ID,
    ],
    // queryConstraints: [where('type', '==', 'vehicle')],
    filterFn: filterActiveItems,
    includeMetadataChanges: trackSync,
  });

  const vehicles = useMemo(
    () =>
      (firecallItems?.filter((item) => item?.type === 'vehicle') ||
        []) as Fzg[],
    [firecallItems]
  );

  const tacticalUnits = useMemo(
    () =>
      (firecallItems?.filter((item) => item?.type === 'tacticalUnit') ||
        []) as TacticalUnit[],
    [firecallItems]
  );

  const rohre = useMemo(
    () =>
      (firecallItems.filter((item) => item?.type === 'rohr') || []) as Rohr[],
    [firecallItems]
  );
  const otherItems = useMemo(
    () =>
      firecallItems?.filter(
        (item) =>
          NON_DISPLAYABLE_ITEMS.indexOf(item?.type || 'fallback') < 0 &&
          item?.type !== 'rohr' &&
          item.type !== 'vehicle' &&
          item.type !== 'diary'
      ) || [],
    [firecallItems]
  );

  const displayItems = useMemo(
    () =>
      firecallItems?.filter(
        (item) => NON_DISPLAYABLE_ITEMS.indexOf(item?.type || 'fallback') < 0
      ) || [],
    [firecallItems]
  );

  return {
    vehicles,
    tacticalUnits,
    rohre,
    otherItems,
    displayItems,
    firecallItems,
    /** Geladen und vom Server bestätigt, nicht nur aus dem lokalen Cache. */
    synced: !loading && !fromCache,
  };
}
