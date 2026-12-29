import { doc } from 'firebase/firestore';
import { setDocLocal } from '../../../../lib/firestoreClient';
import L from 'leaflet';
import { LatLngPosition } from '../../../../common/geo';

import { firestore } from '../../../firebase/firebase';
import {
  Area,
  FIRECALL_COLLECTION_ID,
  FIRECALL_ITEMS_COLLECTION_ID,
} from '../../../firebase/firestore';
import { logAuditChange } from '../../../../hooks/useAuditLog';
import { recordItemPatches } from '../../../../hooks/undo/recordUndo';
import {
  calculateDistance,
  getConnectionPositions,
} from '../connection/distance';
import { calculateArea } from './area';

export async function updateFirecallPositions(
  firecallId: string,
  newPos: L.LatLng,
  fcItem: Area,
  index: number,
  email?: string
) {
  if (fcItem.id && newPos && fcItem.positions) {
    const positions: LatLngPosition[] = getConnectionPositions(fcItem);
    positions.splice(index, 1, [newPos.lat, newPos.lng]);
    await updateConnectionInFirestore(firecallId, fcItem, positions, email);
  }
}

export async function deleteFirecallPosition(
  firecallId: string,
  fcItem: Area,
  index: number,
  email?: string
) {
  if (fcItem.id && fcItem.positions) {
    const positions: LatLngPosition[] = getConnectionPositions(fcItem);
    positions.splice(index, 1);
    await updateConnectionInFirestore(firecallId, fcItem, positions, email);
  }
}

const updateConnectionInFirestore = async (
  firecallId: string,
  fcItem: Area,
  positions: LatLngPosition[],
  email?: string
) => {
  if (fcItem.id) {
    const newValue = {
      positions: JSON.stringify(positions),
      distance: Math.round(calculateDistance(positions)),
      // Wie in `updateConnectionInFirestore`: Mit den Punkten ändert sich
      // auch die Fläche.
      area: Math.round(calculateArea(positions)),
    };
    void recordItemPatches(firecallId, email, 'update', [
      { id: fcItem.id, type: fcItem.type || 'area', name: fcItem.name, patch: newValue },
    ]);
    setDocLocal(
      doc(
        firestore,
        FIRECALL_COLLECTION_ID,
        firecallId,
        FIRECALL_ITEMS_COLLECTION_ID,
        fcItem.id
      ),
      newValue,
      {
        merge: true,
      }
    );

    if (email) {
      logAuditChange(firecallId, email, {
        action: 'update',
        elementType: fcItem.type || 'area',
        elementId: fcItem.id,
        elementName: fcItem.name || '',
        // Die Punkte selbst gehören ins Protokoll — nur die Länge sagt
        // nicht, was sich geändert hat, und lässt sich nicht zurückholen.
        previousValue: {
          positions: fcItem.positions,
          distance: fcItem.distance,
          area: fcItem.area,
        },
        newValue,
      });
    }
  }
};
