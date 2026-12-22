import { expect, it } from 'vitest';
import { degreesToCompass } from './compass';

it('names the direction in the language of the user', () => {
  expect(degreesToCompass(333)).toBe('NNW');
  expect(degreesToCompass(359)).toBe('N');
  expect(degreesToCompass(68)).toBe('ONO');
  expect(degreesToCompass(68, 'en')).toBe('ENE');
  expect(degreesToCompass(null)).toBe('-');
});
