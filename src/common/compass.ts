const LABELS_DE = [
  'N', 'NNO', 'NO', 'ONO', 'O', 'OSO', 'SO', 'SSO',
  'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW',
];

/** 16-point compass direction, `-` without a value. */
export function degreesToCompass(degrees: number | null, locale = 'de'): string {
  if (degrees === null || isNaN(degrees)) return '-';
  const normalized = ((degrees % 360) + 360) % 360;
  const label = LABELS_DE[Math.round(normalized / 22.5) % 16];
  return locale === 'de' ? label : label.replaceAll('O', 'E');
}
