'use client';

import { LatLngPosition } from '../../../../common/geo';
import { Connection, MultiPointItem } from '../../../firebase/firestore';
import {
  connectionDisplayPositions,
  getConnectionPositions,
  isStreetRoutingEnabled,
  isStreetRoutingItem,
  itemRoutingProfile,
  itemRoutingSignature,
  routedPositions,
} from '../../../../common/connectionGeometry';

export {
  connectionDisplayPositions,
  isStreetRoutingEnabled,
  isStreetRoutingItem,
  itemRoutingProfile,
  itemRoutingSignature,
  routedPositions,
};

/**
 * Straßen-Routing einer Leitung: gespeicherte Geometrie, ihre Gültigkeit und
 * das Nachziehen, wenn sich die Punkte geändert haben.
 *
 * Die Geometrie steht am Element, damit die Karte sie zeichnen kann, ohne zu
 * routen — ein Aufruf je Änderung, keiner je Render.
 */

/**
 * Ob das Routing fehlgeschlagen ist und deshalb die Luftlinie gilt. Wird an der
 * Leitung ausgewiesen, damit eine zu kurze Meterangabe nicht für die Wahrheit
 * genommen wird.
 */
export function isStreetRoutingFallback(item: MultiPointItem): boolean {
  const connection = item as Connection;
  return (
    isStreetRoutingEnabled(item) &&
    connection.routingFailed === 'true' &&
    connection.routedFor === itemRoutingSignature(item)
  );
}

export type RoutingTodo = 'none' | 'clear' | 'route';

const hasStoredRouting = (item: MultiPointItem): boolean => {
  const connection = item as Connection;
  return !!(
    connection.routedPositions ||
    connection.routedFor ||
    connection.routingFailed
  );
};

/**
 * Was an einer Leitung zu tun ist, nachdem sie sich geändert hat.
 *
 * `'route'` nur bei tatsächlichem Bedarf: Eine Geometrie, die zu den Punkten
 * passt, bleibt stehen — und ein Routing, das für genau diese Punkte schon
 * gescheitert ist, wird nicht bei jeder weiteren Änderung erneut versucht.
 */
export function routingTodo(item: MultiPointItem): RoutingTodo {
  if (!isStreetRoutingItem(item.type)) return 'none';

  if (!isStreetRoutingEnabled(item) || getConnectionPositions(item).length < 2) {
    return hasStoredRouting(item) ? 'clear' : 'none';
  }

  if (routedPositions(item) || isStreetRoutingFallback(item)) return 'none';
  return 'route';
}
