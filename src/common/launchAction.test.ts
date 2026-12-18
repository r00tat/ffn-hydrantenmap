import { describe, expect, it } from 'vitest';
import { LAUNCH_PARAM, parseLaunchAction, stripLaunchAction } from './launchAction';

describe('parseLaunchAction', () => {
  it('erkennt den Sprach-Assistenten', () => {
    expect(parseLaunchAction(`?${LAUNCH_PARAM}=assistant`)).toBe('assistant');
  });

  it('erkennt den neuen Tagebucheintrag', () => {
    expect(parseLaunchAction('?foo=1&start=diary')).toBe('diary');
  });

  it('ignoriert unbekannte Aktionen', () => {
    expect(parseLaunchAction('?start=deleteAll')).toBeUndefined();
  });

  it('ohne Parameter keine Aktion', () => {
    expect(parseLaunchAction('')).toBeUndefined();
    expect(parseLaunchAction('?vehicle=1')).toBeUndefined();
  });
});

describe('stripLaunchAction', () => {
  it('entfernt nur den Startparameter', () => {
    expect(stripLaunchAction('/map?start=assistant&vehicle=1#x')).toBe(
      '/map?vehicle=1#x',
    );
  });

  it('lässt ohne weitere Parameter kein Fragezeichen stehen', () => {
    expect(stripLaunchAction('/tagebuch?start=diary')).toBe('/tagebuch');
  });

  it('ändert eine Adresse ohne Startparameter nicht', () => {
    expect(stripLaunchAction('/fahrtenbuch?vehicle=2')).toBe('/fahrtenbuch?vehicle=2');
  });
});
