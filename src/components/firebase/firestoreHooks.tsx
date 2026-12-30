import useFirecallRecords from '../../hooks/useFirecallRecords';
import { filterActiveItems, FirecallItem } from './firestore';

export function useFirecallItems() {
  return useFirecallRecords<FirecallItem>('item', { filterFn: filterActiveItems });
}
