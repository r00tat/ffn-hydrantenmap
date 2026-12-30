'use client';

import Box from '@mui/material/Box';
import { styled } from '@mui/material/styles';
import L from 'leaflet';
import { useEffect } from 'react';
import {
  LayersControl,
  MapContainer,
  ScaleControl,
  TileLayer,
  useMap,
  WMSTileLayer,
} from 'react-leaflet';
import { defaultPosition } from '../../hooks/constants';
import { useMapEditable } from '../../hooks/useMapEditor';
import Clusters from './Clusters';
import Leitungen from './Leitungen/Draw';
import { LeitungsProvider } from './Leitungen/context';
import { DrawingProvider } from './Drawing/DrawingContext';
import DrawingCanvas from './Drawing/DrawingCanvas';
import DrawingToolbar from './Drawing/DrawingToolbar';
import MapMultiSelect from './selection/MapMultiSelect';
import MapActionButtons from './MapActionButtons';
import ScaleRatioControl from './ScaleRatioControl';
import MapSidebar from './MapSidebar';
import PositionAction from './PositionAction';
import SimulationFab from '../simulation/SimulationFab';
import FitBoundsToItems from './FitBoundsToItems';
import UpdateMapPosition from './UpdateMapPosition';
import { DistanceLayer } from './layers/DistanceLayer';
import FirecallLayer from './layers/FirecallLayer';
import TimelineHighlight from '../timeline/TimelineHighlight';
import HoseLineDraftLayer from './layers/HoseLineDraftLayer';
import CustomMapLayers from './layers/CustomMapLayers';
import LayerErrorBoundary from './layers/LayerErrorBoundary';
import HoehenlinienLayer from './layers/HoehenlinienLayer';
import { HOEHENLINIEN_LAYER_NAME } from './layers/hoehenlinien';
import LiveLocationLayer from './layers/LiveLocationLayer';
import LocationsLayer from './layers/LocationsLayer';
import DistanceMarker from './markers/DistanceMarker';
import PowerOutageLayer from './layers/PowerOutageLayer';
import RoadEventsLayer, {
  ROAD_EVENTS_LAYER_NAME,
} from './layers/RoadEventsLayer';
import PegelstandLayer from './layers/PegelstandLayer';
import StreckenkilometerLayer, {
  STRECKENKILOMETER_LAYER_NAME,
} from './layers/StreckenkilometerLayer';
import WetterstationLayer from './layers/WetterstationLayer';
import PositionMarker from './markers/PositionMarker';
import {
  availableLayers,
  isWmsLayer,
  overlayLayers,
  wmsTileSize,
} from './tiles';

function ActionButtons() {
  const map = useMap();
  return <MapActionButtons map={map} />;
}

const StyledMapContainer = styled(MapContainer, {
  shouldForwardProp: (prop) => prop !== 'isEditable',
})<{ isEditable?: boolean }>(({ theme, isEditable = false }) => ({
  [theme.breakpoints.down('md')]: {
    width: '100%',
  },
  [theme.breakpoints.up('md')]: {
    width: '80%',
  },
}));

export default function Map() {
  useEffect(() => {
    delete (L.Icon.Default.prototype as any)._getIconUrl;

    L.Icon.Default.mergeOptions({
      iconRetinaUrl: '/icons/leaflet/marker-icon-2x.png',
      iconUrl: '/icons/leaflet/marker-icon.png',
      shadowUrl: '/icons/leaflet/marker-shadow.png',
    });
  }, []);

  const editable = useMapEditable();

  return (
    <Box
      // Der PDF-Export der Print-Seite ersetzt diesen Block als Ganzes durch
      // eine Aufnahme der Karte — s. printMapSnapshot.ts.
      className="map-area"
      sx={{
        display: 'flex',
        overflow: 'hidden',
        flex: 1,
        minHeight: 0,
        height: '100%',
      }}
    >
      <StyledMapContainer
        isEditable={editable}
        center={defaultPosition}
        zoom={17}
        maxZoom={24}
        scrollWheelZoom={true}
      >
        <LayersControl position="topright">
          {' '}
          {Object.entries(availableLayers).map(([key, layer], index) => (
            <LayersControl.BaseLayer
              checked={index == 0}
              name={layer.name}
              key={key}
            >
              {isWmsLayer(layer) ? (
                <WMSTileLayer
                  layers={layer.options.layers}
                  attribution={layer.options.attribution}
                  url={layer.url}
                  maxZoom={layer.options.maxZoom}
                  maxNativeZoom={layer.options.maxNativeZoom}
                  bounds={layer.options.bounds}
                  format={layer.options.format}
                  transparent={layer.options.transparent}
                  tileSize={wmsTileSize(layer)}
                  key={key}
                />
              ) : (
                <TileLayer
                  attribution={layer.options.attribution}
                  url={layer.url}
                  maxZoom={layer.options.maxZoom}
                  maxNativeZoom={layer.options.maxNativeZoom}
                  bounds={layer.options.bounds}
                  subdomains={layer.options.subdomains}
                  key={key}
                />
              )}
            </LayersControl.BaseLayer>
          ))}
          <LayerErrorBoundary name="Einsatz">
            <FirecallLayer />
            <TimelineHighlight />
          </LayerErrorBoundary>
          <LayersControl.Overlay name="Einsatzorte" checked>
            <LayerErrorBoundary name="Einsatzorte">
              <LocationsLayer />
            </LayerErrorBoundary>
          </LayersControl.Overlay>
          <LayersControl.Overlay name="Entfernung">
            <LayerErrorBoundary name="Entfernung">
              <DistanceMarker />
            </LayerErrorBoundary>
          </LayersControl.Overlay>
          <LayerErrorBoundary name="Hydranten">
            <Clusters />
          </LayerErrorBoundary>
          <LayersControl.Overlay name="Umkreis">
            <LayerErrorBoundary name="Umkreis">
              <DistanceLayer />
            </LayerErrorBoundary>
          </LayersControl.Overlay>
          <LayersControl.Overlay name="Position" checked>
            <LayerErrorBoundary name="Position">
              <PositionMarker />
            </LayerErrorBoundary>
          </LayersControl.Overlay>
          <LayersControl.Overlay name="Live-Standorte" checked>
            <LayerErrorBoundary name="Live-Standorte">
              <LiveLocationLayer />
            </LayerErrorBoundary>
          </LayersControl.Overlay>
          <LayersControl.Overlay name="Stromausfälle">
            <LayerErrorBoundary name="Stromausfälle">
              <PowerOutageLayer />
            </LayerErrorBoundary>
          </LayersControl.Overlay>
          <LayersControl.Overlay name={ROAD_EVENTS_LAYER_NAME}>
            <LayerErrorBoundary name={ROAD_EVENTS_LAYER_NAME}>
              <RoadEventsLayer />
            </LayerErrorBoundary>
          </LayersControl.Overlay>
          <LayersControl.Overlay name="Pegelstände">
            <LayerErrorBoundary name="Pegelstände">
              <PegelstandLayer />
            </LayerErrorBoundary>
          </LayersControl.Overlay>
          <LayersControl.Overlay name="Wetterstationen">
            <LayerErrorBoundary name="Wetterstationen">
              <WetterstationLayer />
            </LayerErrorBoundary>
          </LayersControl.Overlay>
          <LayersControl.Overlay name={STRECKENKILOMETER_LAYER_NAME}>
            <LayerErrorBoundary name={STRECKENKILOMETER_LAYER_NAME}>
              <StreckenkilometerLayer />
            </LayerErrorBoundary>
          </LayersControl.Overlay>
          <LayersControl.Overlay name={HOEHENLINIEN_LAYER_NAME}>
            <LayerErrorBoundary name={HOEHENLINIEN_LAYER_NAME}>
              <HoehenlinienLayer />
            </LayerErrorBoundary>
          </LayersControl.Overlay>
          {Object.entries(overlayLayers)
            .filter(([, layer]) => !isWmsLayer(layer))
            .map(([key, layer]) => (
              <LayersControl.Overlay
                name={layer.name}
                key={key}
                checked={layer.enabled}
              >
                <TileLayer
                  attribution={layer.options.attribution}
                  url={layer.url}
                  maxZoom={layer.options.maxZoom}
                  maxNativeZoom={layer.options.maxNativeZoom}
                  bounds={layer.options.bounds}
                  subdomains={layer.options.subdomains}
                  key={key}
                />
              </LayersControl.Overlay>
            ))}
          {Object.entries(overlayLayers)
            .filter(([, layer]) => isWmsLayer(layer))
            .map(([key, layer]) => (
              <LayersControl.Overlay name={layer.name} key={key}>
                <WMSTileLayer
                  layers={layer.options.layers}
                  attribution={layer.options.attribution}
                  url={layer.url}
                  maxZoom={layer.options.maxZoom}
                  maxNativeZoom={layer.options.maxNativeZoom}
                  bounds={layer.options.bounds}
                  subdomains={layer.options.subdomains}
                  key={key}
                  format={layer.options.format}
                  transparent={layer.options.transparent}
                  tileSize={wmsTileSize(layer)}
                  uppercase={layer.options.uppercase}
                />
              </LayersControl.Overlay>
            ))}
          <CustomMapLayers />
        </LayersControl>
        <ScaleControl position="bottomright" metric={true} imperial={false} />
        <ScaleRatioControl />
        {/* <FullscreenControl /> */}
        <FitBoundsToItems />
        <UpdateMapPosition />
        <LayerErrorBoundary name="Leitungsvorschlag">
          <HoseLineDraftLayer />
        </LayerErrorBoundary>
        <LeitungsProvider>
          <DrawingProvider>
            <ActionButtons />
            <Leitungen />
            <DrawingCanvas />
            <DrawingToolbar />
            <MapMultiSelect />
          </DrawingProvider>
        </LeitungsProvider>
        <PositionAction />
        <SimulationFab />
      </StyledMapContainer>
      <MapSidebar />
    </Box>
  );
}
