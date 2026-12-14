'use client';

import L from 'leaflet';
import { useEffect, useMemo, useRef, useState } from 'react';
import { LayerGroup, Marker, Popup } from 'react-leaflet';
import { recordError } from '../../firebase/crashlytics';
import { useLayerDataSource } from './LayerDataSource';
import { formatOutageTime, isValidLatLng, PowerOutage } from './powerOutageUtils';
import useOverlayVisible from './useOverlayVisible';

const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

const powerOutageIcon = L.divIcon({
  html: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="28" height="28" fill="#d32f2f" stroke="#fff" stroke-width="1"><path d="M13 2L3 14h8l-1 8 10-12h-8l1-8z"/></svg>`,
  className: '',
  iconSize: [28, 28],
  iconAnchor: [14, 14],
  popupAnchor: [0, -14],
});

function usePowerOutageData(visible: boolean) {
  const [outages, setOutages] = useState<PowerOutage[]>([]);
  const lastFetchRef = useRef<number>(0);
  const mountedRef = useRef(true);
  const { powerOutages } = useLayerDataSource();

  useEffect(() => {
    mountedRef.current = true;
    if (!visible) return;

    const refresh = async () => {
      try {
        const data = await powerOutages();
        if (mountedRef.current) {
          setOutages(Array.isArray(data) ? data : []);
          lastFetchRef.current = Date.now();
        }
      } catch (err) {
        console.error('Failed to fetch power outage data', err);
        void recordError(err, { source: 'power-outage-layer' });
      }
    };

    const age = Date.now() - lastFetchRef.current;
    if (age >= CACHE_TTL_MS) {
      refresh();
    }

    const interval = setInterval(refresh, CACHE_TTL_MS);

    return () => {
      mountedRef.current = false;
      clearInterval(interval);
    };
  }, [visible, powerOutages]);

  return outages;
}

export default function PowerOutageLayer() {
  const { visible, eventHandlers } = useOverlayVisible();
  const outages = usePowerOutageData(visible);

  // Never hand invalid coordinates to Leaflet — L.latLng() throws on NaN and
  // would take the whole map down.
  const markers = useMemo(
    () => outages.filter((outage) => isValidLatLng(outage.lat, outage.lng)),
    [outages],
  );

  return (
    <LayerGroup
      eventHandlers={eventHandlers}
      attribution='Störungsinfo: <a href="https://analytics.netzburgenland.at/stoerungsinfo" target="_blank" rel="noopener noreferrer">Netz Burgenland</a>'
    >
      {markers.map((outage) => (
        <Marker position={[outage.lat, outage.lng]} icon={powerOutageIcon} key={outage.id}>
          <Popup>
            <b>{outage.stationBezeichnung}</b>
            <br />
            {outage.netzgemeinde} ({outage.netzbezirk})
            <br />
            {outage.anlass}
            <br />
            Netz: {outage.netz}
            <br />
            Beginn: {formatOutageTime(outage.ausfallBeginn)}
            {formatOutageTime(outage.ausfallEnde) && (
              <>
                <br />
                Ende: {formatOutageTime(outage.ausfallEnde)}
              </>
            )}
          </Popup>
        </Marker>
      ))}
    </LayerGroup>
  );
}
