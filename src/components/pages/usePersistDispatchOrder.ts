'use client';

import { doc } from 'firebase/firestore';
import { useEffect, useRef } from 'react';
import type { DispatchOrder } from '../../common/crewProposal/dispatchOrder';
import { firestore } from '../firebase/firebase';
import { FIRECALL_COLLECTION_ID, type Firecall } from '../firebase/firestore';
import { updateDocLocal } from '../../lib/firestoreClient';

function sameOrder(
  stored: Firecall['dispatchOrder'],
  order: { id: string; name: string; vehicles: readonly string[] },
): boolean {
  return (
    stored?.id === order.id &&
    stored?.name === order.name &&
    stored.vehicles.length === order.vehicles.length &&
    stored.vehicles.every((name, i) => name === order.vehicles[i])
  );
}

/**
 * Hält die gewählte Ausrückeordnung am Einsatz fest (`dispatchOrder`), damit
 * der Monitor die Fahrzeuge in ihrer Reihenfolge zeigt.
 *
 * Geschrieben wird nur, wenn sich die hier bestimmte Ordnung ändert — nicht
 * schon, weil am Einsatz eine andere steht. Sonst schrieben sich zwei Tablets
 * mit verschiedener Wahl gegenseitig ständig um; so gilt die letzte Änderung.
 */
export default function usePersistDispatchOrder({
  firecallId,
  stored,
  order,
  enabled,
}: {
  firecallId: string | undefined;
  stored: Firecall['dispatchOrder'];
  order: DispatchOrder | undefined;
  /** Schreibrecht, und Regeln samt Alarm sind geladen. */
  enabled: boolean;
}) {
  const lastKey = useRef<string | undefined>(undefined);
  const key = order ? JSON.stringify([order.id, order.name, order.vehicles]) : undefined;

  useEffect(() => {
    if (!enabled || !firecallId || !order || key === lastKey.current) return;
    lastKey.current = key;
    const next = { id: order.id, name: order.name, vehicles: [...order.vehicles] };
    if (sameOrder(stored, next)) return;
    updateDocLocal(doc(firestore, FIRECALL_COLLECTION_ID, firecallId), { dispatchOrder: next });
    // `stored` bewusst nicht als Auslöser: siehe oben.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, firecallId, key]);
}
