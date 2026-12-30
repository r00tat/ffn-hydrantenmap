'use client';

import NavigationIcon from '@mui/icons-material/Navigation';
import Box from '@mui/material/Box';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { degreesToCompass } from '../../../common/compass';
import { isWeatherCurrent } from '../../../common/stationWeather';
import useStationWeather from '../../../hooks/useStationWeather';
import useTicker from '../../../hooks/useTicker';
import { useDashboard, type WidgetProps } from '../dashboardContext';
import { Metric, useTimeOfDay, WidgetEmpty, WidgetList, WidgetRow } from '../widgetUi';

/** A missing value is never 0. */
const rounded = (value: number | null, factor = 1) =>
  value === null ? '–' : Math.round(value * factor);
const KMH = 3.6;

/** Wind and air of the nearest stations; the arrow points where the wind goes. */
export default function WeatherWidget({ size }: WidgetProps) {
  const t = useTranslations('firecallDashboard.weather');
  const locale = useLocale();
  const { firecall } = useDashboard();
  const time = useTimeOfDay();
  const now = useTicker(60_000).getTime();
  const { lat, lng } = firecall;
  const position = useMemo(
    () => (typeof lat === 'number' && typeof lng === 'number' ? { lat, lng } : null),
    [lat, lng],
  );
  const weather = useStationWeather(true, position);

  if (!weather || !isWeatherCurrent(weather, now)) return <WidgetEmpty>{t('none')}</WidgetEmpty>;

  const direction = degreesToCompass(weather.windDirection, locale);
  const wind = (
    <Metric
      value={
        <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
          {t('kmh', { value: rounded(weather.windSpeed, KMH) })}
          {weather.windDirection !== null && (
            <NavigationIcon
              fontSize="small"
              sx={{ transform: `rotate(${weather.windDirection + 180}deg)` }}
            />
          )}
        </Box>
      }
      label={t('windFrom', { direction, temperature: rounded(weather.temperature) })}
    />
  );
  if (size === 'S') return wind;
  return (
    <>
      {wind}
      <WidgetList>
        <WidgetRow
          primary={t('gusts')}
          actions={t('kmh', { value: rounded(weather.windGust, KMH) })}
        />
        <WidgetRow primary={t('humidity')} actions={`${rounded(weather.humidity)} %`} />
        <WidgetRow
          primary={t('station')}
          secondary={weather.source}
          actions={time(new Date(weather.time).toISOString())}
        />
      </WidgetList>
    </>
  );
}
