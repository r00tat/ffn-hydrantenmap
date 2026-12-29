import { useLeafletContext } from '@react-leaflet/core';
import { where } from 'firebase/firestore';
import L from 'leaflet';
import React, {
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useState,
} from 'react';
import { getHeatmapColor } from '../../../common/heatmap';
import { countCrewByVehicle } from '../../../common/vehicle-utils';
import useFirebaseCollection from '../../../hooks/useFirebaseCollection';
import { FirecallContext, useFirecallId } from '../../../hooks/useFirecall';
import {
  filterDisplayableItems,
  FIRECALL_COLLECTION_ID,
  FIRECALL_ITEMS_COLLECTION_ID,
  FirecallItem,
  FirecallLayer,
} from '../../firebase/firestore';
import { getItemInstance } from '../../FirecallItems/elements';
import { FirecallVehicle } from '../../FirecallItems/elements/FirecallVehicle';
import { MarkerRenderOptions } from '../../FirecallItems/elements/marker/FirecallItemDefault';
import ItemOverlay from '../../FirecallItems/ItemOverlay';
import useMapEditor, {
  useHistoryPathSegments,
  useMapEditorCanEdit,
} from '../../../hooks/useMapEditor';
import useFirecallItemUpdate from '../../../hooks/useFirecallItemUpdate';
import copyAndSaveFirecallItems from '../../../hooks/copyLayer';
import { sortByZIndex, useFirecallLayers } from '../../../hooks/useFirecallLayers';
import useFirebaseLogin from '../../../hooks/useFirebaseLogin';
import ItemContextMenu from '../../FirecallItems/ItemContextMenu';
import { useMapSelectionStore } from '../selection/MapSelectionContext';

export interface FirecallLayerOptions {
  layer?: FirecallLayer;
  pane?: string;
}

function renderMarker(
  record: FirecallItem,
  setFirecallItem: (item: FirecallItem) => void,
  options?: MarkerRenderOptions,
  crewCountMap?: Map<string, number>,
  atsCountMap?: Map<string, number>
) {
  try {
    const instance = getItemInstance(record);
    if (record.type === 'vehicle' && crewCountMap && 'crewCount' in instance) {
      (instance as FirecallVehicle).crewCount = crewCountMap.get(record.id || '') ?? 0;
      (instance as FirecallVehicle).atsCount =
        atsCountMap?.get(record.id || '') ?? 0;
    }
    if (options?.dataSchema) {
      instance._renderDataSchema = options.dataSchema;
    }
    return instance.renderMarker(setFirecallItem, options);
  } catch (err) {
    console.error('Failed to render item ', record, err);
  }
  return <></>;
}

export default function FirecallItemsLayer({
  layer,
  pane,
}: FirecallLayerOptions) {
  const firecallId = useFirecallId();
  const { crewAssignments } = useContext(FirecallContext);
  const { crewCount: crewCountMap, atsCount: atsCountMap } = useMemo(
    () => countCrewByVehicle(crewAssignments),
    [crewAssignments]
  );
  const [firecallItem, setFirecallItem] = useState<FirecallItem>();
  const historyPathSegments = useHistoryPathSegments();
  const activeLayers = useFirecallLayers();
  const queryConstraints = useMemo(
    () => (layer?.id ? [where('layer', '==', layer.id)] : []),
    [layer]
  );
  const filterFn = useMemo(
    () =>
      layer?.id
        ? filterDisplayableItems
        : (e: FirecallItem) =>
            // Show items with no layer, or items whose layer no longer exists
            // (orphaned items from deleted layers)
            (e.layer === undefined ||
              e.layer === '' ||
              !(e.layer in activeLayers)) &&
            filterDisplayableItems(e),
    [layer?.id, activeLayers]
  );

  const records = useFirebaseCollection<FirecallItem>({
    collectionName: FIRECALL_COLLECTION_ID,
    queryConstraints,
    pathSegments: [
      firecallId,
      ...historyPathSegments,
      FIRECALL_ITEMS_COLLECTION_ID,
    ],
    filterFn,
  });

  // Für die Mehrfachauswahl: welche Elemente diese Ebene gerade zeigt. Ob sie
  // eingeblendet ist, entscheidet die Leaflet-Ebene, in der sie hängt — die
  // Komponente bleibt auch bei ausgeblendetem Overlay gemountet.
  const selectionStore = useMapSelectionStore();
  const { map, layerContainer } = useLeafletContext();
  const registrationKey = useId();
  const historyMode = historyPathSegments.length > 0;
  useEffect(() => {
    if (!selectionStore || historyMode) return;
    return selectionStore.register(registrationKey, {
      items: records,
      isVisible: () =>
        !layerContainer ||
        (layerContainer as unknown) === map ||
        map.hasLayer(layerContainer as L.Layer),
    });
  }, [selectionStore, historyMode, registrationKey, records, map, layerContainer]);

  const heatmapConfig = layer?.heatmapConfig;
  const dataSchema = layer?.dataSchema;
  const layerShowLabels =
    layer?.showLabels === undefined
      ? undefined
      : layer.showLabels === 'true' || layer.showLabels === true as any;

  const allValues = useMemo(() => {
    if (!heatmapConfig?.enabled || !heatmapConfig?.activeKey) return [];
    return records
      .map((r) => (r.fieldData as Record<string, unknown>)?.[heatmapConfig.activeKey])
      .filter((v): v is number => typeof v === 'number');
  }, [records, heatmapConfig]);

  const sortedRecords = useMemo(() => sortByZIndex(records), [records]);

  // react-leaflet adds each item as a Leaflet layer on mount and does NOT
  // re-add it when the React array is merely reordered (stable keys → no
  // remount). Within a shared pane the visual stacking equals the DOM insertion
  // order, so persisting a new zIndex alone has no visible effect (Bug: z-order
  // context menu "keine Funktion"). Keying the rendered list on a signature of
  // all (id, zIndex) pairs forces a remount in sorted order whenever a zIndex
  // actually changes, which re-adds the Leaflet layers in the correct stacking
  // order. The signature is order-independent (sorted), so normal edits/drags
  // (which only change `datum`/position) leave it untouched — no flicker.
  const orderSignature = useMemo(
    () =>
      records
        .map((r) => `${r.id ?? ''}:${r.zIndex ?? 0}`)
        .sort()
        .join('|'),
    [records]
  );

  // Context menu state
  const [contextMenuTarget, setContextMenuTarget] = useState<FirecallItem>();
  const [contextMenuPos, setContextMenuPos] = useState<{
    top: number;
    left: number;
  }>();
  // Map position the menu was opened at — lets location-aware items (areas,
  // lines) offer "add a point here" at the clicked spot.
  const [contextMenuLatLng, setContextMenuLatLng] = useState<L.LatLng>();
  const { email } = useFirebaseLogin();

  const handleContextMenu = useCallback(
    (item: FirecallItem, event: L.LeafletMouseEvent) => {
      setContextMenuTarget(item);
      setContextMenuLatLng(event.latlng);
      setContextMenuPos({
        top: event.originalEvent.clientY,
        left: event.originalEvent.clientX,
      });
    },
    []
  );

  const closeContextMenu = useCallback(() => {
    setContextMenuTarget(undefined);
    setContextMenuPos(undefined);
    setContextMenuLatLng(undefined);
  }, []);

  const { editable, setEditable } = useMapEditor();
  const canEdit = useMapEditorCanEdit();
  const updateItem = useFirecallItemUpdate('record');

  const handleEdit = useCallback(
    (item: FirecallItem) => {
      if (!editable) setEditable(true);
      setFirecallItem(item);
    },
    [editable, setEditable]
  );

  const handleDelete = useCallback(
    (item: FirecallItem) => updateItem({ ...item, deleted: true }),
    [updateItem]
  );

  const handleCopy = useCallback(
    (item: FirecallItem) => copyAndSaveFirecallItems(firecallId, item),
    [firecallId]
  );

  const customActions = useMemo(() => {
    if (!contextMenuTarget) return undefined;
    return getItemInstance(contextMenuTarget).contextMenuItems(closeContextMenu, {
      latLng: contextMenuLatLng,
      firecallId,
      email,
    });
  }, [contextMenuTarget, closeContextMenu, contextMenuLatLng, firecallId, email]);

  return (
    <>
      <React.Fragment key={orderSignature}>
        {sortedRecords.map((record) => {
        let heatmapColor: string | undefined;
        if (heatmapConfig?.enabled && heatmapConfig?.activeKey) {
          const value = (record.fieldData as Record<string, unknown>)?.[heatmapConfig.activeKey];
          heatmapColor =
            typeof value === 'number'
              ? getHeatmapColor(value, heatmapConfig, allValues)
              : '#999999';
        }
        return (
          <React.Fragment key={record.id}>
            <>{renderMarker(record, setFirecallItem, {
              pane,
              onContextMenu: handleContextMenu,
              heatmapColor,
              dataSchema,
              layerShowLabels,
              layerLabelFields: layer?.labelFields,
            }, crewCountMap, atsCountMap)}</>
          </React.Fragment>
        );
        })}
      </React.Fragment>
      {firecallItem && (
        <ItemOverlay
          item={firecallItem}
          close={() => setFirecallItem(undefined)}
        />
      )}
      {/* Ohne Schreibrecht führen Bearbeiten, Kopieren und die Z-Order-Aktionen
          nur in ein `permission-denied` — dann bleibt das Kontextmenü auf die
          reinen Ansichts-Aktionen beschränkt. */}
      {contextMenuPos && (
        <ItemContextMenu
          item={contextMenuTarget}
          siblings={records}
          anchorPosition={contextMenuPos}
          onClose={closeContextMenu}
          onEdit={canEdit ? handleEdit : undefined}
          onDelete={editable ? handleDelete : undefined}
          onCopy={canEdit ? handleCopy : undefined}
          customActions={customActions}
        />
      )}
    </>
  );
}
