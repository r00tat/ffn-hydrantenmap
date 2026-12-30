'use client';

import Box from '@mui/material/Box';
import L from 'leaflet';
import { useEffect, useMemo } from 'react';
import { LayersControl, MapContainer, ScaleControl, TileLayer, useMap } from 'react-leaflet';
import type { LatLngPosition } from '../../common/geo';
import useFirecallLocations from '../../hooks/useFirecallLocations';
import useVehicles from '../../hooks/useVehicles';
import FirecallLayer from '../Map/layers/FirecallLayer';
import LayerErrorBoundary from '../Map/layers/LayerErrorBoundary';
import LiveLocationLayer from '../Map/layers/LiveLocationLayer';
import LocationsLayer from '../Map/layers/LocationsLayer';
import { availableLayers } from '../Map/tiles';

const MAX_ZOOM = 17;

/** Fits everything in; again only when points are added, not when one moves. */
function Viewport({ center }: { center: LatLngPosition }) {
  const map = useMap();
  const { displayItems } = useVehicles();
  const { locations } = useFirecallLocations();
  const points = useMemo(() => {
    const list: LatLngPosition[] = [center];
    for (const { lat, lng } of [...displayItems, ...locations]) {
      if (lat && lng) list.push([lat, lng]);
    }
    return list;
  }, [center, displayItems, locations]);

  useEffect(() => {
    if (points.length < 2) map.setView(center, MAX_ZOOM);
    else map.fitBounds(L.latLngBounds(points), { padding: [30, 30], maxZoom: MAX_ZOOM });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, center[0], center[1], points.length]);

  // The widget changes its size when it is expanded.
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);
  return null;
}

/** Map of the dashboard: the layers of the firecall without any tools. */
export default function DashboardMap({ center }: { center: LatLngPosition }) {
  const base = availableLayers.basemap_hdpi;
  return (
    <Box
      sx={{
        height: '100%',
        // The layers need a control to hang on, it is not meant to be used.
        '& .leaflet-control-layers': { display: 'none' },
      }}
    >
      <MapContainer
        center={center}
        zoom={MAX_ZOOM}
        maxZoom={20}
        style={{ height: '100%', width: '100%' }}
        // Scrolling the page must not get stuck in the map.
        scrollWheelZoom={false}
        dragging={!L.Browser.mobile}
      >
        <TileLayer
          url={base.url}
          attribution={base.options.attribution}
          maxZoom={base.options.maxZoom}
          maxNativeZoom={base.options.maxNativeZoom}
          subdomains={base.options.subdomains}
        />
        <LayersControl position="topright">
          <LayerErrorBoundary name="Einsatz">
            <FirecallLayer />
          </LayerErrorBoundary>
          <LayersControl.Overlay name="Einsatzorte" checked>
            <LayerErrorBoundary name="Einsatzorte">
              <LocationsLayer />
            </LayerErrorBoundary>
          </LayersControl.Overlay>
          <LayersControl.Overlay name="Live-Standorte" checked>
            <LayerErrorBoundary name="Live-Standorte">
              <LiveLocationLayer />
            </LayerErrorBoundary>
          </LayersControl.Overlay>
        </LayersControl>
        <ScaleControl position="bottomright" metric imperial={false} />
        <Viewport center={center} />
      </MapContainer>
    </Box>
  );
}
