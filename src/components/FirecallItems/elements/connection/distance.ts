import { getConnectionPositions } from '../../../../common/connectionGeometry';
import { LatLngPosition } from '../../../../common/geo';
import { toLatLng } from '../../../../hooks/leafletFunctions';
import { Connection, MultiPointItem } from '../../../firebase/firestore';

export { getConnectionPositions };

export const calculateDistance = (positions: LatLngPosition[]): number => {
  let distance = 0;
  positions.forEach((p, index) => {
    if (index > 0) {
      distance += toLatLng(p[0], p[1]).distanceTo(
        toLatLng(positions[index - 1][0], positions[index - 1][1])
      );
    }
  });
  return distance;
};

export const calculateDistanceForConnection = (record: Connection) =>
  Math.round(calculateDistance(getConnectionPositions(record)));
