import { describe, expect, it } from 'vitest';
import {
  combineWeather,
  mergeWeatherSchema,
  nearestStations,
  WEATHER_MAX_AGE_MS,
  weatherFieldData,
  WeatherStation,
} from './stationWeather';

const station = (id: string, lat: number, is_active = true): WeatherStation => ({
  id, name: id.toUpperCase(), lat, lon: 16.84, is_active,
});
const HERE = { lat: 47.95, lng: 16.84 };
const TIME = Date.parse('2026-12-22T13:30+00:00');
const near = nearestStations(
  [station('far', 47.86), station('off', 47.95, false), station('wind', 47.951), station('vienna', 48.6)],
  HERE,
  5,
);

describe('nearestStations', () => {
  it('sorts by distance and leaves out inactive and remote stations', () => {
    expect(near.map((s) => s.id)).toEqual(['wind', 'far']);
  });
});

describe('combineWeather', () => {
  const weather = combineWeather(
    near,
    {
      wind: { TL: null, RF: null, FF: 1.3, FFX: 3.3, DD: 347 },
      far: { TL: 7.9, RF: 82, FF: 2.4, FFX: 3.8, DD: 340 },
    },
    TIME,
  );

  it('takes the air from the next station when the nearest only has wind', () => {
    expect(weather).toEqual({
      time: TIME,
      source: 'FAR (10 km) / WIND (0 km)',
      temperature: 7.9,
      humidity: 82,
      windSpeed: 1.3,
      windGust: 3.3,
      windDirection: 347,
    });
  });

  it('is null when no station has values', () => {
    expect(combineWeather(near, {}, TIME)).toBeNull();
  });

  it('becomes data fields, but only while it is current', () => {
    expect(weatherFieldData(weather, TIME)).toMatchObject({
      wetter_temperatur: 7.9,
      wetter_wind: 1.3,
      wetter_windrichtung: 347,
      wetter_station: expect.stringContaining('WIND (0 km), '),
    });
    expect(weatherFieldData(weather, TIME + WEATHER_MAX_AGE_MS + 1)).toEqual({});
    expect(weatherFieldData(null, TIME)).toEqual({});
  });

  it('leaves out missing values instead of writing 0', () => {
    expect(
      weatherFieldData({ ...weather!, windGust: null }, TIME),
    ).not.toHaveProperty('wetter_windspitze');
  });
});

describe('mergeWeatherSchema', () => {
  it('adds the missing fields once', () => {
    const schema = mergeWeatherSchema([
      { key: 'co_ppm', label: 'CO', unit: 'ppm', type: 'number' },
    ]);
    expect(schema?.[0].key).toBe('co_ppm');
    expect(schema).toHaveLength(7);
    expect(mergeWeatherSchema(schema!)).toBeNull();
  });
});
