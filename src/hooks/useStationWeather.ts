import { useEffect, useEffectEvent, useRef, useState } from 'react';
import {
  combineWeather,
  nearestStations,
  StationValues,
  StationWeather,
  WeatherStation,
} from '../common/stationWeather';

const API_URL =
  'https://dataset.api.hub.geosphere.at/v1/station/current/tawes-v1-10min';
const STATION_COUNT = 5;
const POLL_INTERVAL_MS = 10 * 60_000;
const RETRY_INTERVAL_MS = 60_000;

interface CurrentResponse {
  timestamps: string[];
  features: {
    properties: {
      station: string;
      parameters: Record<string, { data: (number | null)[] }>;
    };
  }[];
}

let stationsCache: WeatherStation[] | undefined;

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`weather request failed: ${response.status}`);
  return response.json();
}

async function fetchWeather(position: {
  lat: number;
  lng: number;
}): Promise<StationWeather | null> {
  stationsCache ??= (
    await fetchJson<{ stations: WeatherStation[] }>(`${API_URL}/metadata`)
  ).stations;
  // The choice is made here: the position itself never leaves the device.
  const stations = nearestStations(stationsCache, position, STATION_COUNT);
  if (stations.length === 0) return null;
  const ids = stations.map((s) => s.id).join(',');
  const current = await fetchJson<CurrentResponse>(
    `${API_URL}?parameters=TL,RF,FF,FFX,DD&station_ids=${ids}&output_format=geojson`,
  );
  const values = Object.fromEntries(
    current.features.map(({ properties }): [string, StationValues] => [
      properties.station,
      Object.fromEntries(
        Object.entries(properties.parameters).map(([key, p]) => [
          key,
          p.data.at(-1),
        ]),
      ),
    ]),
  );
  const time = Date.parse(current.timestamps.at(-1) ?? '');
  return Number.isNaN(time) ? null : combineWeather(stations, values, time);
}

/**
 * Weather of the GeoSphere stations around `position`, renewed every 10
 * minutes. After a failure the last weather stays; whoever uses it checks the
 * age (`isWeatherCurrent`).
 */
export default function useStationWeather(
  enabled: boolean,
  position: { lat: number; lng: number } | null,
): StationWeather | null {
  const [weather, setWeather] = useState<StationWeather | null>(null);
  const nextFetchRef = useRef(0);
  const active = enabled && position !== null;

  const refresh = useEffectEvent(async () => {
    const now = Date.now();
    if (!position || now < nextFetchRef.current) return;
    nextFetchRef.current = now + POLL_INTERVAL_MS;
    try {
      setWeather(await fetchWeather(position));
    } catch (err) {
      console.warn('[Weather] loading failed', err);
      nextFetchRef.current = now + RETRY_INTERVAL_MS;
    }
  });

  useEffect(() => {
    if (!active) return;
    void refresh();
    const timer = setInterval(() => void refresh(), RETRY_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [active]);

  return weather;
}
