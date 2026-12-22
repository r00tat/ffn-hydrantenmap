import haversine from 'haversine-distance';
import type { DataSchemaField } from '../components/firebase/firestore';

/** Stations further away say little about the wind at the scene. */
const MAX_DISTANCE_M = 40_000;
/** Stations report every 10 minutes; older values are not recorded. */
export const WEATHER_MAX_AGE_MS = 60 * 60_000;

export interface WeatherStation {
  id: string;
  name: string;
  lat: number;
  lon: number;
  is_active: boolean;
}

/** Latest values of a station, keyed by TAWES parameter (TL, RF, FF, FFX, DD). */
export type StationValues = Record<string, number | null | undefined>;

export interface StationWeather {
  /** Time of the values (ms since epoch). */
  time: number;
  /** Station names with distance, e.g. "PODERSDORF (9 km)". */
  source: string;
  temperature: number | null;
  humidity: number | null;
  /** m/s */
  windSpeed: number | null;
  /** m/s */
  windGust: number | null;
  /** Degrees the wind comes from. */
  windDirection: number | null;
}

interface LatLng {
  lat: number;
  lng: number;
}

/** The active stations around `position`, nearest first. */
export function nearestStations(
  stations: WeatherStation[],
  position: LatLng,
  count: number,
): (WeatherStation & { distance: number })[] {
  return stations
    .filter((s) => s.is_active)
    .map((s) => ({ ...s, distance: haversine(position, s) }))
    .filter((s) => s.distance <= MAX_DISTANCE_M)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, count);
}

/**
 * Takes air and wind each from the nearest station that measures them: some
 * stations only have a wind sensor. `stations` has to be sorted by distance.
 */
export function combineWeather(
  stations: (WeatherStation & { distance: number })[],
  values: Record<string, StationValues>,
  time: number,
): StationWeather | null {
  const nearest = (parameter: string) =>
    stations.find((s) => typeof values[s.id]?.[parameter] === 'number');
  const air = nearest('TL');
  const wind = nearest('FF');
  if (!air && !wind) return null;
  const value = (station: WeatherStation | undefined, parameter: string) =>
    (station && values[station.id][parameter]) ?? null;
  const names = [air, wind].flatMap((s) =>
    s ? [`${s.name} (${Math.round(s.distance / 1000)} km)`] : [],
  );
  return {
    time,
    source: [...new Set(names)].join(' / '),
    temperature: value(air, 'TL'),
    humidity: value(air, 'RF'),
    windSpeed: value(wind, 'FF'),
    windGust: value(wind, 'FFX'),
    windDirection: value(wind, 'DD'),
  };
}

export function isWeatherCurrent(weather: StationWeather, now: number): boolean {
  return now - weather.time <= WEATHER_MAX_AGE_MS;
}

const SOURCE_KEY = 'wetter_station';
const VALUE_FIELDS = [
  ['temperature', 'wetter_temperatur', 'Lufttemperatur', '°C'],
  ['humidity', 'wetter_feuchte', 'Luftfeuchte', '%'],
  ['windSpeed', 'wetter_wind', 'Wind', 'm/s'],
  ['windGust', 'wetter_windspitze', 'Windspitze', 'm/s'],
  ['windDirection', 'wetter_windrichtung', 'Wind aus', '°'],
] as const;

/** Stored in the layer like the other measuring fields, hence German data. */
const WEATHER_FIELDS: DataSchemaField[] = [
  ...VALUE_FIELDS.map(
    ([, key, label, unit]): DataSchemaField => ({
      key,
      label,
      unit,
      type: 'number',
    }),
  ),
  { key: SOURCE_KEY, label: 'Wetterstation', unit: '', type: 'text' },
];

/** Data fields for a measuring point; empty without current weather. */
export function weatherFieldData(
  weather: StationWeather | null | undefined,
  now: number,
): Record<string, string | number> {
  if (!weather || !isWeatherCurrent(weather, now)) return {};
  const data: Record<string, string | number> = {};
  for (const [property, key] of VALUE_FIELDS) {
    const value = weather[property];
    if (value !== null) data[key] = value;
  }
  const time = new Date(weather.time).toLocaleTimeString('de-AT', {
    hour: '2-digit',
    minute: '2-digit',
  });
  data[SOURCE_KEY] = `${weather.source}, ${time}`;
  return data;
}

/** Schema including the weather fields, or `null` if nothing is missing. */
export function mergeWeatherSchema(
  schema: DataSchemaField[] | undefined,
): DataSchemaField[] | null {
  const existing = schema ?? [];
  const known = new Set(existing.map((f) => f.key));
  const missing = WEATHER_FIELDS.filter((f) => !known.has(f.key));
  return missing.length ? [...existing, ...missing] : null;
}
