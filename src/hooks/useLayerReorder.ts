import { useCallback } from 'react';
import { FirecallLayer } from '../components/firebase/firestore';
import { newUndoGroup } from './undo/undoStore';
import useFirecallItemUpdate from './useFirecallItemUpdate';

/**
 * Moves a layer to the place of another one. `displayLayers` is in display
 * order: the top of the list has the highest zIndex and is drawn above the
 * others. Returns only the layers whose zIndex changes.
 */
export function reorderedLayers(
  displayLayers: readonly FirecallLayer[],
  activeId: string,
  overId: string,
): FirecallLayer[] {
  const from = displayLayers.findIndex((l) => l.id === activeId);
  const to = displayLayers.findIndex((l) => l.id === overId);
  if (from < 0 || to < 0 || from === to) return [];
  const reordered = [...displayLayers];
  const [moved] = reordered.splice(from, 1);
  reordered.splice(to, 0, moved);
  return reordered.flatMap((layer, index) => {
    const zIndex = reordered.length - 1 - index;
    return (layer.zIndex ?? 0) === zIndex
      ? []
      : [{ ...layer, type: 'layer', zIndex } as FirecallLayer];
  });
}

export default function useLayerReorder(
  displayLayers: readonly FirecallLayer[],
): (activeId: string, overId: string) => void {
  const updateItem = useFirecallItemUpdate('record');
  return useCallback(
    (activeId, overId) => {
      const undoGroup = newUndoGroup();
      reorderedLayers(displayLayers, activeId, overId).forEach((layer) => {
        // The hook already reports a failure to the user.
        updateItem(layer, undefined, { undoGroup }).catch(() => undefined);
      });
    },
    [displayLayers, updateItem],
  );
}
