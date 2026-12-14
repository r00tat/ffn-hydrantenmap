'use client';

import { doc, onSnapshot } from 'firebase/firestore';
import { ReactNode, useEffect, useMemo, useState } from 'react';
import useCrewAssignments from '../../hooks/useCrewAssignments';
import {
  FirecallContext,
  FirecallContextType,
} from '../../hooks/useFirecall';
import { MapEditorContext, MapEditorOptions } from '../../hooks/useMapEditor';
import { firestore } from '../firebase/firebase';
import { Firecall, FIRECALL_COLLECTION_ID } from '../firebase/firestore';
import FirecallLayerProvider from '../providers/FirecallLayerProvider';

const noopAsync = async () => {};

/**
 * Der Monitor bearbeitet nichts: Die Kartenebenen lesen `editable`, und die
 * Vorgabe des Kontexts ist bearbeitbar.
 */
const READ_ONLY_EDITOR: MapEditorOptions = {
  canWrite: false,
  editable: false,
  setEditable: () => {},
  saveHistory: () => {},
  saveInProgress: false,
  history: [],
  selectHistory: () => {},
  historyPathSegments: [],
  historyModeActive: false,
  selectFirecallItem: () => {},
  openFirecallItemDialog: () => {},
  editFirecallItemIsOpen: false,
  setEditFirecallItemIsOpen: () => {},
  lastSelectedLayer: '',
  setLastSelectedLayer: () => {},
};

/**
 * Einsatz-Kontext für den Monitor: fest der Einsatz aus der Sitzung statt
 * des zuletzt gewählten. So lesen Karte und Detailansicht mit denselben Hooks
 * wie die App, ohne deren Provider-Kette (Drawer, Position, Funk …).
 */
export default function MonitorFirecallProvider({
  firecallId,
  children,
}: {
  firecallId?: string;
  children: ReactNode;
}) {
  // Mit der ID gespeichert: Nach einem Wechsel gilt der alte Stand sofort
  // nicht mehr, ohne ihn im Effekt zurückzusetzen.
  const [snapshotState, setSnapshotState] = useState<{
    id: string;
    firecall?: Firecall;
  }>();

  useEffect(() => {
    if (!firecallId) return;
    return onSnapshot(
      doc(firestore, FIRECALL_COLLECTION_ID, firecallId),
      (snapshot) =>
        setSnapshotState({
          id: firecallId,
          firecall: snapshot.exists()
            ? ({ ...snapshot.data(), id: snapshot.id } as Firecall)
            : undefined,
        }),
      (err) => console.error(`monitor firecall ${firecallId}`, err),
    );
  }, [firecallId]);

  const firecall =
    firecallId && snapshotState?.id === firecallId
      ? snapshotState.firecall
      : undefined;

  const { crewAssignments } = useCrewAssignments(firecall?.id ?? 'unknown');

  const value: FirecallContextType = useMemo(
    () => ({
      firecall,
      crewAssignments,
      assignVehicle: noopAsync,
      updateFunktion: noopAsync,
    }),
    [firecall, crewAssignments],
  );

  return (
    <FirecallContext.Provider value={value}>
      <MapEditorContext.Provider value={READ_ONLY_EDITOR}>
        <FirecallLayerProvider>{children}</FirecallLayerProvider>
      </MapEditorContext.Provider>
    </FirecallContext.Provider>
  );
}
