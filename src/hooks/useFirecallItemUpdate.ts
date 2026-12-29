'use client';
import {
  collection,
  doc,
  getDocs,
  query,
  where,
  writeBatch,
} from 'firebase/firestore';
import { commitBatchLocal, setDocLocal } from '../lib/firestoreClient';
import { useCallback } from 'react';
import { firestore } from '../components/firebase/firebase';
import {
  FIRECALL_COLLECTION_ID,
  FIRECALL_ITEMS_COLLECTION_ID,
  FirecallItem,
  FirecallLayer,
} from '../components/firebase/firestore';
import { ensureConnectionDerived } from '../components/FirecallItems/elements/connection/ensureConnectionDerived';
import { isStreetRoutingItem } from '../components/FirecallItems/elements/connection/streetRouting';
import { useSnackbar } from '../components/providers/SnackbarProvider';
import useFirebaseLogin from './useFirebaseLogin';
import { useFirecallId } from './useFirecall';
import { useAuditLog } from './useAuditLog';
import { isAuthError } from './auth/ensureFreshAuth';
import { auditActionForUpdate } from '../common/auditAction';
import { cachedDocData } from './cachedDocData';
import { recomputeLayerItems } from './recomputeLayerItems';
import { addToUndoStep, noteDerivedWrite, pushUndo } from './undo/undoStore';
import { differingFields, type UndoKind } from '../common/undoChange';

// Die Item-Klassen-Registry (`../components/FirecallItems/elements`) lädt alle
// Elementklassen auf Modulebene, und mehrere davon hängen an `leaflet`. Ein
// Import auf Modulebene hier schließt außerdem einen Kreis: Das
// Löschwasserförderungs-Panel braucht diesen Hook, `ConnectionComponent` lädt
// das Panel, und `FirecallMultiPoint` lädt `ConnectionComponent` — die
// Oberklasse von `FirecallConnection` wäre beim `extends` noch undefined.
// Deshalb erst im Callback, genau wie in `useFirecallItemAdd`.
async function getFirecallItemClass(type: string | undefined) {
  const { getItemClass } = await import('../components/FirecallItems/elements');
  return getItemClass(type);
}

/**
 * What a write means for the undo stack:
 * - `record`: an action of the user, becomes an undo step
 * - `derived`: computed by the app from the user's own input; no step, but not
 *   a foreign change to earlier steps either
 * - `none`: everything else (recordings, the assistant, writes that also
 *   change crew or locations). An earlier step of the element then no longer
 *   applies.
 */
export type UndoMode = 'record' | 'derived' | 'none';

export interface FirecallItemUpdateOptions {
  undo?: UndoMode;
  undoKind?: UndoKind;
  /** Joins several updates into one undo step. */
  undoGroup?: string;
}

/** @param defaultUndo Undo mode for calls that do not name one. */
export default function useFirecallItemUpdate(defaultUndo: UndoMode = 'none') {
  const firecallId = useFirecallId();
  const { email } = useFirebaseLogin();
  const logChange = useAuditLog();
  const showSnackbar = useSnackbar();
  return useCallback(
    async (
      item: FirecallItem,
      previousItem?: FirecallItem,
      { undo = defaultUndo, undoKind, undoGroup }: FirecallItemUpdateOptions = {}
    ) => {
      const newData: any = {
        datum: new Date().toISOString(),
        ...Object.entries(item)
          .filter(([k, v]) => v !== undefined && v !== null && v !== '')
          .reduce((p, [k, v]) => {
            p[k] = v;
            return p;
          }, {} as any),
        updatedAt: new Date().toISOString(),
        updatedBy: email,
      };
      const itemClass = await getFirecallItemClass(item?.type);
      console.info(
        `update of firecall ${itemClass.firebaseCollectionName()} ${
          item.id
        }: ${JSON.stringify(item)}`
      );

      // A layer is followed by writes to its elements, see below.
      let layerDone: () => void = () => undefined;
      try {
        const itemRef = doc(
          firestore,
          FIRECALL_COLLECTION_ID,
          firecallId,
          itemClass.firebaseCollectionName(),
          '' + item.id
        );
        // Viele Aufrufer übergeben keinen Vorzustand; ohne ihn fehlt im
        // Audit-Log, was vor der Änderung im Feld stand.
        const cachedPrevious = await cachedDocData(itemRef);

        // Lokal: wartet nicht auf den Server, siehe `setDocLocal`.
        setDocLocal(itemRef, newData, { merge: false });

        const collectionName = itemClass.firebaseCollectionName();
        // Only the full document from the cache will do: `previousItem` may be
        // partial, and an undo would write it back as if it were complete.
        let undoStep: number | undefined;
        if (undo === 'record' && cachedPrevious && item.id) {
          // Right away and not after the elements of a layer: reading them can
          // wait for the server, and what the user does in the meantime would
          // end up below this step.
          undoStep = pushUndo({
            firecallId,
            user: email,
            kind: undoKind ?? (item.deleted === true ? 'delete' : 'update'),
            group: undoGroup,
            changes: [
              {
                collection: collectionName,
                id: '' + item.id,
                type: item.type,
                name: item.name || '',
                before: cachedPrevious,
                after: newData,
              },
            ],
            pending:
              item.type === 'layer'
                ? new Promise<void>((resolve) => {
                    layerDone = resolve;
                  })
                : undefined,
          });
        } else if (undo === 'derived' && cachedPrevious && item.id) {
          const written = differingFields(cachedPrevious, newData);
          noteDerivedWrite(
            firecallId,
            collectionName,
            '' + item.id,
            (after) => ({
              ...after,
              ...Object.fromEntries(written.map((key) => [key, newData[key]])),
            })
          );
        }

        // Also before the elements of a layer: the change is written, whatever
        // becomes of them.
        const prev = cachedPrevious || previousItem || item.original;
        logChange({
          action: auditActionForUpdate(prev, newData),
          elementType: item.type,
          elementId: item.id || '',
          elementName: item.name || '',
          ...(prev
            ? { previousValue: { ...prev, original: undefined, eventHandlers: undefined } }
            : {}),
          newValue: newData,
        });

        // Straßen-Routing und Höhenprofil hängen an Feldern, die hier
        // gespeichert werden: an den Optionen selbst, am Routing-Profil, an den
        // Punkten und an der Dimension. Alle können sich mit diesem
        // Schreibvorgang geändert haben.
        // Nicht abwarten: Routing und Höhen fragen Dienste im Netz ab, und
        // offline hinge sonst das Speichern an deren Zeitüberschreitung. Die
        // Funktion wirft nicht.
        if (isStreetRoutingItem(item.type) && !item.deleted) {
          void ensureConnectionDerived(firecallId, newData);
        }

        // When a layer is deleted, cascade to all items in that layer
        if (item.type === 'layer' && item.deleted === true && item.id) {
          const itemsCol = collection(
            firestore,
            FIRECALL_COLLECTION_ID,
            firecallId,
            FIRECALL_ITEMS_COLLECTION_ID
          );
          const snapshot = await getDocs(
            query(itemsCol, where('layer', '==', item.id))
          );
          // Nur die noch sichtbaren Elemente: Was schon vorher gelöscht war,
          // soll beim Wiederherstellen der Ebene gelöscht bleiben. Daran
          // erkennt `useFirecallItemRestore` die Elemente über
          // `deletedWithLayer`.
          const active = snapshot.docs.filter((d) => d.data().deleted !== true);
          if (active.length > 0) {
            const batch = writeBatch(firestore);
            const now = new Date().toISOString();
            active.forEach((d) => {
              batch.update(d.ref, {
                deleted: true,
                deletedWithLayer: item.id,
                updatedAt: now,
                updatedBy: email,
              });
            });
            // Read before the commit, the documents still are as they were.
            const previous = active.map((d) => ({ id: d.id, data: d.data() }));
            commitBatchLocal(batch, `Ebene ${item.id} löschen`);
            if (undoStep !== undefined) {
              addToUndoStep(
                firecallId,
                email,
                undoStep,
                previous.map(({ id, data }) => ({
                  collection: FIRECALL_ITEMS_COLLECTION_ID,
                  id,
                  type: data.type,
                  name: data.name || '',
                  before: data,
                  after: { ...data, deleted: true, deletedWithLayer: item.id },
                }))
              );
            }
            previous.forEach(({ id, data }) => {
              logChange({
                action: 'delete',
                elementType: data.type,
                elementId: id,
                elementName: data.name || '',
                previousValue: data,
                newValue: { deleted: true, deletedWithLayer: item.id },
              });
            });
          }
        }

        // When a layer's dataSchema changes and has computed fields, recalculate all items
        if (item.type === 'layer' && item.id && !item.deleted) {
          await recomputeLayerItems(
            firecallId,
            item.id,
            (item as FirecallLayer).dataSchema,
            email
          );
        }
      } catch (err) {
        console.error('Failed to update firecall item:', err);
        const reloadAction = {
          label: 'Neu laden',
          onClick: () => window.location.reload(),
        };
        if (isAuthError(err)) {
          showSnackbar(
            'Sitzung abgelaufen. Änderung wurde nicht gespeichert. Bitte Seite neu laden und erneut anmelden.',
            'error',
            reloadAction,
          );
        } else {
          showSnackbar(
            'Element konnte nicht aktualisiert werden. Bitte Verbindung prüfen und erneut versuchen.',
            'error',
            reloadAction,
          );
        }
        throw err;
      } finally {
        layerDone();
      }
    },
    [defaultUndo, email, firecallId, logChange, showSnackbar]
  );
}
