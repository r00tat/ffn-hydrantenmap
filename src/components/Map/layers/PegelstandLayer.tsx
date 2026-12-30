'use client';

import L from 'leaflet';
import { LayerGroup, Marker, Popup } from 'react-leaflet';
import useWaterLevels, { waterLevelDetailUrl } from '../../../hooks/useWaterLevels';
import useOverlayVisible from './useOverlayVisible';

function createWaterDropIcon(color: string): L.DivIcon {
  return L.divIcon({
    html: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="28" height="28"><path d="M12 2c0 0-8 9.5-8 14a8 8 0 0 0 16 0c0-4.5-8-14-8-14z" fill="${color}" stroke="#fff" stroke-width="1"/></svg>`,
    className: '',
    iconSize: [28, 28],
    iconAnchor: [14, 28],
    popupAnchor: [0, -28],
  });
}

const iconCache = new Map<string, L.DivIcon>();

function getWaterDropIcon(color: string): L.DivIcon {
  let icon = iconCache.get(color);
  if (!icon) {
    icon = createWaterDropIcon(color);
    iconCache.set(color, icon);
  }
  return icon;
}

export default function PegelstandLayer() {
  const { visible, eventHandlers } = useOverlayVisible();
  const { stations: markers } = useWaterLevels(visible);

  return (
    <LayerGroup
      eventHandlers={eventHandlers}
      attribution='Pegelst&auml;nde: <a href="https://wasser.bgld.gv.at" target="_blank" rel="noopener noreferrer">Wasserportal Burgenland</a> | <a href="https://www.noel.gv.at/wasserstand/" target="_blank" rel="noopener noreferrer">Land Nieder&ouml;sterreich</a> | <a href="https://www.hydrografie.steiermark.at/" target="_blank" rel="noopener noreferrer">Land Steiermark</a>'
    >
      {markers.map((marker) => (
        <Marker
          position={[marker.lat, marker.lng]}
          icon={getWaterDropIcon(marker.color)}
          key={`${marker.type}-${marker.slug}`}
        >
          <Popup>
            <b>{marker.name}</b>
            {marker.rivername && (
              <>
                <br />
                <small>{marker.rivername}</small>
              </>
            )}
            {marker.drainLevel && (
              <>
                <br />
                <span
                  style={{
                    display: 'inline-block',
                    width: 10,
                    height: 10,
                    borderRadius: '50%',
                    backgroundColor: marker.color,
                    marginRight: 4,
                    verticalAlign: 'middle',
                  }}
                />
                {marker.drainLevel}
              </>
            )}
            {marker.waterLevel && (
              <>
                <br />
                Wasserstand: {marker.waterLevel} {marker.waterLevelUnit}
              </>
            )}
            {marker.waterLevelForecast && (
              <>
                <br />
                Prognose: {marker.waterLevelForecast} {marker.waterLevelUnit}
              </>
            )}
            {marker.discharge && (
              <>
                <br />
                Abfluss: {marker.discharge} m&sup3;/s
              </>
            )}
            {marker.dischargeForecast && (
              <>
                <br />
                Abfluss-Prognose: {marker.dischargeForecast} m&sup3;/s
              </>
            )}
            {marker.temperature && (
              <>
                <br />
                Wassertemperatur: {marker.temperature} &deg;C
              </>
            )}
            {marker.groundwaterLevel && (
              <>
                <br />
                Grundwasser: {marker.groundwaterLevel} m &uuml;.A.
              </>
            )}
            {(marker.precipitation3h || marker.precipitation12h || marker.precipitation24h) && (
              <>
                <br />
                Niederschlag:
                {marker.precipitation3h && ` ${marker.precipitation3h}mm/3h`}
                {marker.precipitation12h && ` ${marker.precipitation12h}mm/12h`}
                {marker.precipitation24h && ` ${marker.precipitation24h}mm/24h`}
              </>
            )}
            {marker.airTemperature && (
              <>
                <br />
                Lufttemperatur: {marker.airTemperature} &deg;C
              </>
            )}
            {marker.humidity && (
              <>
                <br />
                Luftfeuchtigkeit: {marker.humidity}%
              </>
            )}
            {marker.timestamp && (
              <>
                <br />
                Stand: {marker.timestamp}
              </>
            )}
            <br />
            <a href={waterLevelDetailUrl(marker)} target="_blank" rel="noopener noreferrer">
              Details &rarr;
            </a>
          </Popup>
        </Marker>
      ))}
    </LayerGroup>
  );
}
