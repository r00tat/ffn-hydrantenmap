'use client';

import L from 'leaflet';
import { Circle, Marker, Popup } from 'react-leaflet';
import {
  updatePositionSimulation,
  usePositionSimulation,
} from '../../../hooks/positionSimulation';
import { usePositionContext } from '../../providers/PositionProvider';

export default function PositionMarker() {
  const [position, gotPosition, location] = usePositionContext();
  const { enabled: simulated } = usePositionSimulation();
  const accuracy = location?.coords.accuracy;

  return (
    <>
      {gotPosition && (
        <>
          {accuracy !== undefined && accuracy > 0 && (
            <Circle
              center={position}
              radius={accuracy}
              pathOptions={{
                color: '#1976d2',
                weight: 1,
                fillColor: '#1976d2',
                fillOpacity: 0.1,
              }}
            />
          )}
          <Marker
            position={position}
            key={simulated ? 'simulated' : 'real'}
            draggable={simulated}
            eventHandlers={
              simulated
                ? {
                    dragstart: () => updatePositionSimulation({ held: true }),
                    dragend: (event) => {
                      const { lat, lng } = (event.target as L.Marker).getLatLng();
                      updatePositionSimulation({ lat, lng, held: false });
                    },
                  }
                : undefined
            }
          >
            <Popup>
              aktuelle Position
              <br />
              {Number.parseFloat('' + position.lat).toFixed(6)},
              {Number.parseFloat('' + position.lng).toFixed(6)}
              {position.alt ? <> ({Math.round(position.alt)}m)</> : null}
              {accuracy !== undefined && (
                <>
                  <br />
                  Genauigkeit: ±{Math.round(accuracy)} m
                </>
              )}
            </Popup>
          </Marker>
        </>
      )}
    </>
  );
}
