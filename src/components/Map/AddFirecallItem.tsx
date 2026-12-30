import L from 'leaflet';
import React, { useCallback, useEffect, useState } from 'react';
import { useMap, useMapEvent } from 'react-leaflet';
import useFirecallItemAdd from '../../hooks/useFirecallItemAdd';
import { newUndoGroup } from '../../hooks/undo/undoStore';
import FirecallItemDialog, {
  CloseMultipleOptions,
} from '../FirecallItems/FirecallItemDialog';
import { fcItemClasses, getItemInstance } from '../FirecallItems/elements';
import {
  Connection,
  FirecallItem,
  NON_DISPLAYABLE_ITEMS,
  TacticalUnit,
} from '../firebase/firestore';
import { findPlatoon } from '../pages/quick-add-utils';
import { useLeitungen } from './Leitungen/context';
import { useDrawing } from './Drawing/DrawingContext';
import useMapEditor, { useMapEditorCanEdit } from '../../hooks/useMapEditor';
import { useHotkey } from '../hotkeys/HotkeyProvider';
import MapFocusHandler from '../hotkeys/MapFocusHandler';
import { usePositionContext } from '../providers/PositionProvider';
import {
  merkeFrischAngelegt,
  wasserstandBasis,
} from './Wasserstand/wasserstandAnlegen';
import { locationCreatedEntry } from '../Einsatzorte/locationDiary';
import useLocationDiary from '../Einsatzorte/useLocationDiary';

/**
 * Distance between vehicles added together, in pixels. The icon is 20 px high;
 * on one spot only the topmost vehicle would be visible.
 */
const VEHICLE_SPACING_PX = 26;

/**
 * Upper limit on the ground: zoomed out, a few pixels are hundreds of metres
 * and the vehicles of one brigade would end up in different streets.
 */
const MAX_VEHICLE_SPACING_M = 10;
const METRES_PER_DEGREE_LAT = 111_320;

export interface MapActionButtonsOptions {
  map: L.Map;
}

/**
 * Name eines per Kürzel gesetzten Markers: wie im Dialog „Marker 3", nur über
 * den ganzen Einsatz gezählt statt je Ebene.
 */
export function nextMarkerName(
  typeName: string,
  firecallItems: readonly FirecallItem[],
): string {
  const count = firecallItems.filter((item) => item.type === 'marker').length;
  return `${typeName} ${count + 1}`;
}

export default function AddFirecallItem({
  firecallItems = [],
}: {
  /** Für den Namen eines per Kürzel gesetzten Markers und vorhandene Züge. */
  firecallItems?: FirecallItem[];
}) {
  const map = useMap();
  const [userPosition, gotPosition, , enableTracking] = usePositionContext();
  const leitungen = useLeitungen();
  const drawingCtx = useDrawing();
  const addFirecallItem = useFirecallItemAdd(undefined, { undoable: true });
  const addLocationDiary = useLocationDiary();
  const [fzgDrawing, setFzgDrawing] = useState<FirecallItem>();
  const {
    setEditFirecallItemIsOpen,
    editFirecallItemIsOpen,
    editFirecallItem,
    lastSelectedLayer,
    setLastSelectedLayer,
    setEditable,
    openFirecallItemDialog,
  } = useMapEditor();
  const canEdit = useMapEditorCanEdit();

  const getDefaultPosition = useCallback((): L.LatLng => {
    if (gotPosition && map.getBounds().contains([userPosition.lat, userPosition.lng])) {
      return L.latLng(userPosition.lat, userPosition.lng);
    }
    return map.getCenter();
  }, [map, gotPosition, userPosition]);

  const saveItem = useCallback(
    async (item?: FirecallItem) => {
      if (!item) return;
      const position = getDefaultPosition();
      const angelegt: FirecallItem = {
        datum: new Date().toISOString(),
        lat: position.lat,
        lng: position.lng,
        ...item,
      };

      // Eine Wasserausbreitung braucht die Geländehöhe an ihrem Punkt, sonst
      // steht im Rechner „keine Geländehöhe vor" auf einen Punkt, der gerade
      // gesetzt wurde. Hier ist die Stelle: erst hier steht die endgültige
      // Position fest — bei Maus der Klick, bei Touch die Kartenmitte.
      if (angelegt.type === 'wasserstand') {
        const basis =
          angelegt.lat !== undefined && angelegt.lng !== undefined
            ? await wasserstandBasis([angelegt.lat, angelegt.lng])
            : undefined;
        const created = await addFirecallItem({ ...angelegt, ...(basis ?? {}) });
        // Damit sich der Rechner von selbst öffnet und gleich rechnet, statt
        // erst über Marker-Klick und Symbol im Popup erreichbar zu sein.
        if (created?.id) merkeFrischAngelegt(created.id);
        return;
      }

      await addFirecallItem(angelegt);

      // Wie auf der Seite „Einsatzorte": ein neuer Einsatzort steht auch im
      // Einsatztagebuch, egal wo er angelegt wurde.
      if (angelegt.type === 'location') {
        const { name, beschreibung } = locationCreatedEntry(angelegt);
        void addLocationDiary(name, beschreibung);
      }
    },
    [addFirecallItem, addLocationDiary, getDefaultPosition]
  );

  useMapEvent('mousemove', (e) => {
    if (fzgDrawing) {
      // console.info(`moving marker to ${e.latlng.lat}, ${e.latlng.lng}`);
      setFzgDrawing({
        ...fzgDrawing,
        lat: e.latlng.lat,
        lng: e.latlng.lng,
      });
    }
  });

  useEffect(() => {
    if (editFirecallItemIsOpen) {
      enableTracking();
    }
  }, [editFirecallItemIsOpen, enableTracking]);

  // Disable pointer-events on existing markers while placing a new item
  // so clicks pass through to the map
  useEffect(() => {
    const markerPane = map.getPane('markerPane');
    if (!markerPane || !fzgDrawing) return;
    markerPane.style.pointerEvents = 'none';
    return () => {
      markerPane.style.pointerEvents = '';
    };
  }, [map, fzgDrawing]);

  useMapEvent('click', (e) => {
    if (fzgDrawing) {
      console.info(`dropping marker to ${e.latlng.lat}, ${e.latlng.lng}`);

      const fzgUpdated = {
        ...fzgDrawing,
        lat: e.latlng.lat,
        lng: e.latlng.lng,
      };
      void saveItem(fzgUpdated);
      setFzgDrawing(undefined);
    }
  });

  const handleMultipleVehicles = useCallback(
    async (items: FirecallItem[], options?: CloseMultipleOptions) => {
      setEditFirecallItemIsOpen(false);
      if (items.length > 0) {
        setLastSelectedLayer(items[0].layer || '');
      }
      const pos = getDefaultPosition();
      const undoGroup = newUndoGroup();
      // One below the other, starting at a typed position or the default one.
      const start = L.latLng(items[0]?.lat ?? pos.lat, items[0]?.lng ?? pos.lng);
      const startPoint = map.latLngToContainerPoint(start);
      const below = map.containerPointToLatLng(
        L.point(startPoint.x, startPoint.y + VEHICLE_SPACING_PX),
      );
      const latStep = Math.min(
        start.lat - below.lat,
        MAX_VEHICLE_SPACING_M / METRES_PER_DEGREE_LAT,
      );
      const positionAt = (row: number) => ({
        lat: start.lat - row * latStep,
        lng: start.lng,
      });
      const datum = new Date().toISOString();

      try {
        let unitId: string | undefined;
        if (options?.platoonName) {
          const units = firecallItems.filter(
            (item): item is TacticalUnit =>
              item.type === 'tacticalUnit' && !!item.id && !item.deleted,
          );
          unitId = findPlatoon(units, options.platoonName)?.id;
          if (!unitId) {
            const unit = {
              type: 'tacticalUnit',
              unitType: 'zug',
              name: options.platoonName,
              // The unit chosen in the dialog becomes the one above.
              tacticalUnitId: (items[0] as TacticalUnit).tacticalUnitId,
              layer: items[0].layer,
              datum,
              ...positionAt(-1),
            } as TacticalUnit;
            unitId = (await addFirecallItem(unit, undoGroup))?.id;
          }
        }
        // One after the other, so they are listed in the order typed.
        for (const [index, fzg] of items.entries()) {
          await addFirecallItem(
            {
              datum,
              ...fzg,
              ...positionAt(index),
              ...(unitId ? { tacticalUnitId: unitId } : {}),
            } as FirecallItem,
            undoGroup,
          );
        }
      } catch {
        // `useFirecallItemAdd` shows the message.
      }
    },
    [
      addFirecallItem,
      firecallItems,
      getDefaultPosition,
      map,
      setEditFirecallItemIsOpen,
      setLastSelectedLayer,
    ],
  );

  const fzgDialogClose = useCallback(
    (fzg?: FirecallItem) => {
      setEditFirecallItemIsOpen(false);
      if (fzg) {
        setLastSelectedLayer(fzg.layer || '');
      }
      if (fcItemClasses[fzg?.type || '']?.isPolyline()) {
        leitungen.setIsDrawing(true);
        leitungen.setFirecallItem(fzg as Connection);
      } else if (fzg?.type === 'drawing') {
        drawingCtx.startDrawing({
          name: fzg.name || 'Zeichnung',
          layer: fzg.layer,
        });
      } else {
        if (fzg) {
          console.info(`firecall dialog close for ${fzg.type} ${fzg.name}`);
          if (
            NON_DISPLAYABLE_ITEMS.includes(fzg.type) ||
            // on a touch device it is better to drop the marker and move it afterwards
            navigator.maxTouchPoints > 0
          ) {
            void saveItem({
              ...fzg,
              lat: getDefaultPosition().lat,
              lng: getDefaultPosition().lng,
            });
          } else {
            console.info(
              `waiting for mouse click to set new object ${fzg.type} ${fzg.name}`
            );
            setFzgDrawing({
              ...fzg,
              lat: getDefaultPosition().lat,
              lng: getDefaultPosition().lng,
            });
          }
        }
        // saveItem(fzg);
      }
    },
    [leitungen, drawingCtx, saveItem, getDefaultPosition, setEditFirecallItemIsOpen, setLastSelectedLayer]
  );

  // Escape bricht das Setzen ab, solange der Marker an der Maus hängt.
  useEffect(() => {
    if (!fzgDrawing) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFzgDrawing(undefined);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fzgDrawing]);

  // `M`: Marker ohne Typdialog. Er hängt an der Maus und fällt beim Klick;
  // auf Touch-Geräten gibt es keine Maus, dort fällt er gleich an der
  // Vorgabeposition. Name und Ebene wie im Dialog, bearbeitet wird er danach
  // wie jeder andere.
  const placeMarker = useCallback(() => {
    const instance = getItemInstance({
      type: 'marker',
      layer: lastSelectedLayer || undefined,
    } as FirecallItem);
    const position = getDefaultPosition();
    const marker: FirecallItem = {
      ...instance.filteredData(),
      name: nextMarkerName(instance.markerName(), firecallItems),
      lat: position.lat,
      lng: position.lng,
    };
    if (navigator.maxTouchPoints > 0) {
      void saveItem(marker);
    } else {
      setFzgDrawing(marker);
    }
  }, [firecallItems, getDefaultPosition, lastSelectedLayer, saveItem]);

  useHotkey(
    'map.marker',
    () => {
      setEditable(true);
      placeMarker();
    },
    canEdit,
  );
  const openDialogFor = (type: string) => {
    setEditable(true);
    openFirecallItemDialog({ type } as FirecallItem);
  };
  // Diese Kürzel öffnen den Elementdialog mit vorgewähltem Typ; Leitung,
  // Linie und Fläche gehen danach wie gewohnt ins Zeichnen über.
  useHotkey('map.vehicle', () => openDialogFor('vehicle'), canEdit);
  useHotkey('map.location', () => openDialogFor('location'), canEdit);
  useHotkey('map.connection', () => openDialogFor('connection'), canEdit);
  useHotkey('map.area', () => openDialogFor('area'), canEdit);
  useHotkey('map.line', () => openDialogFor('line'), canEdit);
  useHotkey('map.tacticalUnit', () => openDialogFor('tacticalUnit'), canEdit);
  useHotkey('map.circle', () => openDialogFor('circle'), canEdit);
  useHotkey('map.layer', () => openDialogFor('layer'), canEdit);

  return (
    <>
      <MapFocusHandler />
      {editFirecallItemIsOpen && (
        <FirecallItemDialog
          onClose={fzgDialogClose}
          onCloseMultiple={handleMultipleVehicles}
          type={editFirecallItem?.type || 'marker'}
          item={
            editFirecallItem?.id
              ? editFirecallItem
              : editFirecallItem
                ? { ...editFirecallItem, layer: editFirecallItem.layer ?? lastSelectedLayer }
                : lastSelectedLayer
                  ? { layer: lastSelectedLayer } as FirecallItem
                  : undefined
          }
        />
      )}
      {fzgDrawing && (
        <React.Fragment>
          {getItemInstance(fzgDrawing).renderMarker(() => {}, {
            hidePopup: true,
            disableClick: true,
          })}
        </React.Fragment>
      )}
    </>
  );
}
