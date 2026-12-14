'use client';

import Box from '@mui/material/Box';
import L from 'leaflet';
import { useEffect, useMemo, useState } from 'react';
import {
  CircleMarker,
  LayersControl,
  MapContainer,
  Polyline,
  ScaleControl,
  TileLayer,
  useMap,
  WMSTileLayer,
} from 'react-leaflet';
import { getMonitorRoute } from '../../app/actions/monitorSession';
import type { LatLngPosition } from '../../common/geo';
import type { MonitorMapConfig } from '../../common/monitorLink';
import type { MonitorRoute } from '../../server/monitor/monitorSession';
import useFirecall from '../../hooks/useFirecall';
import useFirecallLocations from '../../hooks/useFirecallLocations';
import useVehicles from '../../hooks/useVehicles';
import Clusters from '../Map/Clusters';
import CustomMapLayers from '../Map/layers/CustomMapLayers';
import FirecallLayer from '../Map/layers/FirecallLayer';
import HoehenlinienLayer from '../Map/layers/HoehenlinienLayer';
import { HOEHENLINIEN_LAYER_NAME } from '../Map/layers/hoehenlinien';
import LayerErrorBoundary from '../Map/layers/LayerErrorBoundary';
import { LayerDataSourceProvider, monitorLayerDataSource } from '../Map/layers/LayerDataSource';
import LiveLocationLayer from '../Map/layers/LiveLocationLayer';
import LocationsLayer from '../Map/layers/LocationsLayer';
import PegelstandLayer from '../Map/layers/PegelstandLayer';
import PowerOutageLayer from '../Map/layers/PowerOutageLayer';
import RoadEventsLayer, { ROAD_EVENTS_LAYER_NAME } from '../Map/layers/RoadEventsLayer';
import StreckenkilometerLayer, {
  STRECKENKILOMETER_LAYER_NAME,
} from '../Map/layers/StreckenkilometerLayer';
import WetterstationLayer from '../Map/layers/WetterstationLayer';
import { availableLayers, isWmsLayer, overlayLayers, TileConfig, wmsTileSize } from '../Map/tiles';

/** Zoom der Ruheansicht ohne Einsatz. */
const IDLE_ZOOM = 15;
const ROUTE_COLOR = '#1565c0';

/**
 * Daten-Ebenen der Hauptkarte, die ihre Daten selbst holen. Sie laden erst,
 * wenn sie auf der Karte liegen (`useOverlayVisible`), und hängen deshalb
 * eingeschaltet am (unsichtbaren) Layer-Control wie auf der Hauptkarte.
 */
const DATA_LAYERS = [
  { key: 'pegelstaende', name: 'Pegelstände', Layer: PegelstandLayer },
  { key: 'wetterstationen', name: 'Wetterstationen', Layer: WetterstationLayer },
  { key: 'stromausfaelle', name: 'Stromausfälle', Layer: PowerOutageLayer },
  { key: 'verkehr', name: ROAD_EVENTS_LAYER_NAME, Layer: RoadEventsLayer },
  { key: 'hoehenlinien', name: HOEHENLINIEN_LAYER_NAME, Layer: HoehenlinienLayer },
  {
    key: 'streckenkilometer',
    name: STRECKENKILOMETER_LAYER_NAME,
    Layer: StreckenkilometerLayer,
  },
] as const;

function TileOrWms({ config }: { config: TileConfig }) {
  return isWmsLayer(config) ? (
    <WMSTileLayer
      layers={config.options.layers}
      attribution={config.options.attribution}
      url={config.url}
      maxZoom={config.options.maxZoom}
      maxNativeZoom={config.options.maxNativeZoom}
      bounds={config.options.bounds}
      format={config.options.format}
      transparent={config.options.transparent}
      tileSize={wmsTileSize(config)}
      uppercase={config.options.uppercase}
    />
  ) : (
    <TileLayer
      attribution={config.options.attribution}
      url={config.url}
      maxZoom={config.options.maxZoom}
      maxNativeZoom={config.options.maxNativeZoom}
      bounds={config.options.bounds}
      subdomains={config.options.subdomains}
    />
  );
}

function useMonitorRoute(token: string, firecallId: string | undefined, enabled: boolean) {
  // Mit dem Einsatz gespeichert, damit nach einem Wechsel nicht die alte
  // Anfahrt stehen bleibt.
  const [loaded, setLoaded] = useState<{
    firecallId: string;
    route?: MonitorRoute;
  }>();
  useEffect(() => {
    if (!enabled || !firecallId) return;
    let cancelled = false;
    getMonitorRoute(token)
      .then((result) => {
        if (!cancelled) setLoaded({ firecallId, route: result });
      })
      .catch((err) => console.error('monitor route failed', err));
    return () => {
      cancelled = true;
    };
  }, [token, firecallId, enabled]);
  return enabled && firecallId && loaded?.firecallId === firecallId ? loaded.route : undefined;
}

/**
 * Ausschnitt der Karte: ohne Einsatz der Standort der Gruppe, mit Einsatz
 * entweder der Einsatzort mit fester Zoomstufe oder alles Relevante
 * (Einsatzort, Elemente, Einsatzorte, Anfahrt) eingepasst. Neu eingepasst
 * wird, sobald neue Punkte dazukommen — nicht bei jeder Änderung, sonst
 * springt die Karte bei jedem Live-Standort.
 */
function MonitorViewport({
  config,
  home,
  route,
}: {
  config: MonitorMapConfig;
  home: LatLngPosition;
  route?: MonitorRoute;
}) {
  const map = useMap();
  const firecall = useFirecall();
  const { displayItems } = useVehicles();
  const { locations } = useFirecallLocations();
  const hasFirecall = firecall.id !== 'unknown' && firecall.lat != null;

  const points = useMemo(() => {
    const list: LatLngPosition[] = [];
    if (!hasFirecall) return list;
    list.push([firecall.lat!, firecall.lng!]);
    if (!config.fitItems) return list;
    for (const item of displayItems) {
      if (item.lat && item.lng) list.push([item.lat, item.lng]);
    }
    for (const loc of locations) {
      if (loc.lat && loc.lng) list.push([loc.lat, loc.lng]);
    }
    for (const position of route?.positions ?? []) list.push(position);
    return list;
  }, [hasFirecall, firecall.lat, firecall.lng, config.fitItems, displayItems, locations, route]);

  const signature = `${firecall.id}:${points.length}:${config.zoom}:${config.fitItems}`;

  useEffect(() => {
    if (!hasFirecall) {
      map.setView(home, IDLE_ZOOM);
    } else if (!config.fitItems || points.length < 2) {
      map.setView(points[0], config.zoom);
    } else {
      map.fitBounds(L.latLngBounds(points), {
        padding: [40, 40],
        maxZoom: config.zoom,
      });
    }
    // Nur bei geänderter Signatur, siehe oben.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, signature, home[0], home[1]]);

  return null;
}

export default function MonitorMap({
  token,
  config,
  home,
}: {
  token: string;
  config: MonitorMapConfig;
  home: LatLngPosition;
}) {
  const firecall = useFirecall();
  const firecallId = firecall.id !== 'unknown' ? firecall.id : undefined;
  const show = (overlay: MonitorMapConfig['overlays'][number]) => config.overlays.includes(overlay);
  const route = useMonitorRoute(token, firecallId, show('route'));
  const base = availableLayers[config.baseLayer] ?? availableLayers.basemap_hdpi;
  const dataSource = useMemo(() => monitorLayerDataSource(token), [token]);

  return (
    <Box
      sx={{
        height: '100%',
        width: '100%',
        // Die Ebenen der App hängen an `LayersControl.Overlay`; ein Bedienfeld
        // braucht der Monitor nicht.
        '& .leaflet-control-layers': { display: 'none' },
      }}
    >
      <MapContainer
        center={home}
        zoom={IDLE_ZOOM}
        maxZoom={20}
        style={{ height: '100%', width: '100%' }}
        zoomControl={false}
        dragging={false}
        scrollWheelZoom={false}
        doubleClickZoom={false}
        touchZoom={false}
        boxZoom={false}
        keyboard={false}
      >
        <TileOrWms config={base} />
        {config.wmsOverlays.map((key) =>
          overlayLayers[key] ? <TileOrWms key={key} config={overlayLayers[key]} /> : null,
        )}
        <LayerDataSourceProvider value={dataSource}>
          <LayersControl position="topright">
            {show('firecall') && firecallId && (
              <LayerErrorBoundary name="Einsatz">
                <FirecallLayer />
              </LayerErrorBoundary>
            )}
            {show('locations') && firecallId && (
              <LayersControl.Overlay name="Einsatzorte" checked>
                <LayerErrorBoundary name="Einsatzorte">
                  <LocationsLayer />
                </LayerErrorBoundary>
              </LayersControl.Overlay>
            )}
            {(show('hydrants') || show('saugstellen') || show('risikoobjekte')) && (
              <LayerErrorBoundary name="Hydranten">
                <Clusters
                  defaultChecked={{
                    hydranten: show('hydrants'),
                    saugstellen: show('saugstellen'),
                    risikoobjekte: show('risikoobjekte'),
                  }}
                />
              </LayerErrorBoundary>
            )}
            {show('mapLayers') && firecallId && <CustomMapLayers />}
            {DATA_LAYERS.filter(({ key }) => show(key)).map(({ key, name, Layer }) => (
              <LayersControl.Overlay key={key} name={name} checked>
                <LayerErrorBoundary name={name}>
                  <Layer />
                </LayerErrorBoundary>
              </LayersControl.Overlay>
            ))}
            {show('liveLocations') && firecallId && (
              <LayersControl.Overlay name="Live-Standorte" checked>
                <LayerErrorBoundary name="Live-Standorte">
                  <LiveLocationLayer />
                </LayerErrorBoundary>
              </LayersControl.Overlay>
            )}
          </LayersControl>
        </LayerDataSourceProvider>
        {route && (
          <>
            <Polyline
              positions={route.positions ?? [route.from, route.to]}
              pathOptions={{
                color: ROUTE_COLOR,
                weight: 6,
                opacity: 0.8,
                dashArray: route.positions ? undefined : '10 10',
              }}
            />
            <CircleMarker
              center={route.from}
              radius={8}
              pathOptions={{ color: ROUTE_COLOR, fillOpacity: 1 }}
            />
          </>
        )}
        <ScaleControl position="bottomright" metric imperial={false} />
        <MonitorViewport config={config} home={home} route={route} />
      </MapContainer>
    </Box>
  );
}
