'use client';

import { doc, getDoc } from 'firebase/firestore';
import { useCallback, useEffect, useState } from 'react';
import useFirecallHistory from '../../hooks/firecallHistory/useFirecallHistory';
import { useSaveHistory } from '../../hooks/firecallHistory/useSaveHistory';
import useAutoSnapshot from '../../hooks/firecallHistory/useAutoSnapshot';
import useSelectHistory from '../../hooks/firecallHistory/useSelectHistory';
import { useTimelineControls } from '../../hooks/timeline/TimelineContext';
import { useFirecallId } from '../../hooks/useFirecall';
import useFirecallWriteAccess from '../../hooks/useFirecallWriteAccess';
import { MapEditorContext, MapEditorOptions } from '../../hooks/useMapEditor';
import { firestore } from '../firebase/firebase';
import { MapSelectionProvider } from '../Map/selection/MapSelectionContext';
import {
  FIRECALL_COLLECTION_ID,
  FIRECALL_HISTORY_COLLECTION_ID,
  FirecallHistory,
  FirecallItem,
} from '../firebase/firestore';

interface MapEditorProviderProps {
  children: React.ReactNode;
}

function useMapEditorProvider() {
  const [editable, setEditable] = useState(false);
  const { saveHistory, saveInProgress } = useSaveHistory();
  const history = useFirecallHistory();
  const {
    historyPathSegments,
    selectHistory: selectSnapshot,
    historyId,
  } = useSelectHistory();
  const { active: replaying, stop: stopReplay } = useTimelineControls();
  // Both show a past state: choosing a snapshot, or none, ends the replay.
  const selectHistory = useCallback(
    (id?: string) => {
      stopReplay();
      selectSnapshot(id);
    },
    [selectSnapshot, stopReplay]
  );
  const [selectedHistory, setSelectedHistory] = useState<
    FirecallHistory | undefined
  >();
  const [selectedFirecallItem, setSelectedFirecallItem] =
    useState<FirecallItem>();
  const [editFirecallItemIsOpen, setEditFirecallItemIsOpen] = useState(false);
  const [editFirecallItem, setEditFirecallItem] = useState<FirecallItem>();
  const [lastSelectedLayer, setLastSelectedLayer] = useState('');
  const firecallId = useFirecallId();
  const canWrite = useFirecallWriteAccess();

  useEffect(() => {
    (async () => {
      console.info(`historyPath has changed: ${historyId}`);
      if (historyId) {
        const historyDoc = doc(
          firestore,
          FIRECALL_COLLECTION_ID,
          firecallId,
          FIRECALL_HISTORY_COLLECTION_ID,
          historyId
        );
        const docSnap = await getDoc(historyDoc);
        if (docSnap.exists()) {
          setSelectedHistory({
            ...docSnap.data(),
            id: historyId,
          } as FirecallHistory);
        } else {
          console.error(`history doc ${historyId} not found`);
          setSelectedHistory(undefined);
        }
      } else {
        setSelectedHistory(undefined);
      }
    })();
  }, [firecallId, historyId]);

  const selectFirecallItem = useCallback((item?: FirecallItem) => {
    setSelectedFirecallItem(item);
  }, []);

  const openFirecallItemDialog = useCallback((item?: FirecallItem) => {
    setEditFirecallItemIsOpen(true);
    setEditFirecallItem(item);
  }, []);

  useAutoSnapshot();

  const options: MapEditorOptions = {
    canWrite,
    // Nur-Lese-Gäste können den Bearbeitungsmodus nicht einschalten, selbst
    // wenn `setEditable` von irgendwo aufgerufen wird.
    editable: historyId || replaying || !canWrite ? false : editable,
    setEditable,
    saveHistory,
    saveInProgress,
    history,
    historyPathSegments,
    selectHistory,
    historyId,
    selectedHistory,
    historyModeActive: !!historyId || replaying,
    selectFirecallItem,
    selectedFirecallItem,
    editFirecallItemIsOpen,
    setEditFirecallItemIsOpen,
    editFirecallItem,
    openFirecallItemDialog,
    lastSelectedLayer,
    setLastSelectedLayer,
  };

  return options;
}

export default function MapEditorProvider({
  children,
}: MapEditorProviderProps) {
  const options = useMapEditorProvider();

  return (
    <MapEditorContext.Provider value={options}>
      {/* Mehrfachauswahl der Karte: eigener Store, damit eine Änderung der
          Auswahl nicht alle Verbraucher des Editor-Kontexts neu rendert. */}
      <MapSelectionProvider>{children}</MapSelectionProvider>
    </MapEditorContext.Provider>
  );
}
