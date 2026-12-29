import { collection } from 'firebase/firestore';
import React, { FC, ReactNode, useCallback, useContext, useState } from 'react';
import useFirebaseLogin from '../../../hooks/useFirebaseLogin';
import { useFirecallId } from '../../../hooks/useFirecall';
import { addDocLocal } from '../../../lib/firestoreClient';
import { logAuditChange } from '../../../hooks/useAuditLog';
import { pushUndo } from '../../../hooks/undo/undoStore';
import { firestore } from '../../firebase/firebase';
import {
  FIRECALL_COLLECTION_ID,
  FIRECALL_ITEMS_COLLECTION_ID,
  MultiPointItem,
} from '../../firebase/firestore';
import { calculateDistance } from '../../FirecallItems/elements/connection/distance';
import { ensureConnectionDerived } from '../../FirecallItems/elements/connection/ensureConnectionDerived';
import { calculateArea } from '../../FirecallItems/elements/area/area';

interface Leitungen {
  isDrawing: boolean;
  setIsDrawing: React.Dispatch<React.SetStateAction<boolean>>;
  firecallItem?: MultiPointItem;
  setFirecallItem: React.Dispatch<
    React.SetStateAction<MultiPointItem | undefined>
  >;
  complete: (positions: L.LatLng[]) => Promise<void>;
  /**
   * Die Dokument-ID der zuletzt gezeichneten Linie.
   *
   * Steht hier und wird nicht als Rückgabewert von `complete` gereicht: Wer sie
   * braucht, ruft `complete` nicht selbst — das tut das Zeichenwerkzeug. Die
   * Seite „Löschwasserversorgung" wählt damit die neu gezeichnete Leitung von
   * selbst aus, statt sie in der Liste suchen zu lassen.
   */
  lastCreatedId?: string;
}

export const LeitungenContext = React.createContext<Leitungen>({
  isDrawing: false,
} as unknown as Leitungen);

export interface LeitungsProviderProps {
  children: ReactNode;
}

export const useLeitungsProvider = (): Leitungen => {
  const [isDrawing, setIsDrawing] = useState(false);
  const [firecallItem, setFirecallItem] = useState<MultiPointItem>();
  const [lastCreatedId, setLastCreatedId] = useState<string>();
  const firecallId = useFirecallId();
  const { email } = useFirebaseLogin();

  const complete = useCallback(
    async (positions: L.LatLng[]) => {
      if (firecallItem) {
        const latLngPositions = positions.map(
          (p) => [p.lat, p.lng] as [number, number]
        );
        const newItem = {
          ...firecallItem,
          lat: positions[0].lat,
          lng: positions[0].lng,
          user: email,
          created: new Date().toISOString(),
          positions: JSON.stringify(latLngPositions),
          distance: Math.round(calculateDistance(latLngPositions)),
          ...(firecallItem.type === 'area'
            ? { area: Math.round(calculateArea(latLngPositions)) }
            : {}),
          destLat: positions[positions.length - 1].lat,
          destLng: positions[positions.length - 1].lng,
        };
        const docRef = addDocLocal(
          collection(
            firestore,
            FIRECALL_COLLECTION_ID,
            firecallId,
            FIRECALL_ITEMS_COLLECTION_ID
          ),
          newItem
        );

        if (email) {
          logAuditChange(firecallId, email, {
            action: 'create',
            elementType: newItem.type,
            elementId: docRef.id,
            elementName: newItem.name || '',
            newValue: newItem,
          });
        }

        pushUndo({
          firecallId,
          user: email,
          kind: 'create',
          changes: [
            {
              collection: FIRECALL_ITEMS_COLLECTION_ID,
              id: docRef.id,
              type: newItem.type,
              name: newItem.name || '',
              after: newItem,
            },
          ],
        });

        // Gesetzt, bevor das Abgeleitete nachgezogen wird: Die Auswahl auf der
        // Seite soll nicht auf Routing und Höhenprofil warten — der Rechner
        // zeigt sie an, sobald sie da sind.
        setLastCreatedId(docRef.id);

        // Eine neu gezeichnete Leitung bekommt Straßenverlauf und
        // Höhenprofil erst hier: Vorher gibt es keine Dokument-ID, unter der
        // sie gespeichert werden könnten.
        void ensureConnectionDerived(firecallId, {
          ...newItem,
          id: docRef.id,
        });
      }
    },
    [email, firecallId, firecallItem]
  );

  return {
    isDrawing,
    setIsDrawing,
    firecallItem,
    setFirecallItem,
    complete,
    lastCreatedId,
  };
};

export const LeitungsProvider: FC<LeitungsProviderProps> = ({ children }) => {
  const leitungen = useLeitungsProvider();
  return (
    <LeitungenContext.Provider value={leitungen}>
      {children}
    </LeitungenContext.Provider>
  );
};

export const useLeitungen = () => useContext(LeitungenContext);
