import { describe, expect, it } from 'vitest';
import {
  adriaOffsetLookup,
  encodeAdriaOffsets,
  terrainAdriaLookup,
} from './adriaOffset';
import type { AdriaOffsetGrid } from './terrainIndexTypes';

/**
 * Ein 3×3-Gitter mit einem Nord-Süd-Verlauf wie im echten Burgenland: der
 * Zuschlag wächst nach Norden. Zeilen laufen von Süd nach Nord.
 */
const grid = (): AdriaOffsetGrid => {
  const offsetsMm = [
    364, 364, 364, // Süd
    404, 404, 404,
    443, 443, 443, // Nord
  ];
  return {
    latMin: 46.9,
    lonMin: 16.1,
    latStep: 0.5,
    lonStep: 0.5,
    meanM: 0.404,
    minM: 0.364,
    maxM: 0.443,
    sourcePoints: 9,
    ...encodeAdriaOffsets(offsetsMm, 3, 3),
  };
};

describe('encodeAdriaOffsets', () => {
  it('kodiert Millimeter verlustfrei in ein Byte je Zelle', () => {
    const encoded = encodeAdriaOffsets([337, 400, 487], 3, 1);
    expect(encoded.baseMm).toBe(337);
    const lookup = adriaOffsetLookup({
      latMin: 0,
      lonMin: 0,
      latStep: 1,
      lonStep: 1,
      meanM: 0,
      minM: 0,
      maxM: 0,
      sourcePoints: 3,
      ...encoded,
    });
    expect(lookup.offsetAt([0, 0])).toBeCloseTo(0.337, 6);
    expect(lookup.offsetAt([0, 2])).toBeCloseTo(0.487, 6);
  });

  it('keeps steps of 1 mm as long as the span fits', () => {
    // Installed clients do not know `stepMm`.
    expect(encodeAdriaOffsets([0, 255], 2, 1).stepMm).toBeUndefined();
  });

  it('takes coarser steps for a span beyond one byte', () => {
    // From the plains to the Alps.
    const encoded = encodeAdriaOffsets([29, 200, 487], 3, 1);
    expect(encoded.stepMm).toBe(2);
    const lookup = adriaOffsetLookup({
      ...grid(),
      latMin: 0,
      lonMin: 0,
      latStep: 1,
      lonStep: 1,
      ...encoded,
    });
    for (const [lng, expected] of [0.029, 0.2, 0.487].entries()) {
      const offset = lookup.offsetAt([0, lng]) as number;
      expect(Math.abs(offset - expected)).toBeLessThan(0.00101);
    }
  });
});

describe('terrainAdriaLookup', () => {
  const wide: AdriaOffsetGrid = {
    ...grid(),
    latMin: 46,
    lonMin: 13,
    latStep: 3,
    lonStep: 5,
    ...encodeAdriaOffsets([100, 100, 100, 100], 2, 2),
  };

  it('prefers the fine grid where it answers', () => {
    const lookup = terrainAdriaLookup({
      adriaOffset: grid(),
      adriaOffsetWide: wide,
    });
    expect(lookup.offsetAt([46.9, 16.1])).toBeCloseTo(0.364, 6);
    expect(lookup.offsetAt([47.5, 14])).toBeCloseTo(0.1, 6);
  });

  it('works with an index that has no wide grid', () => {
    const lookup = terrainAdriaLookup({ adriaOffset: grid() });
    expect(lookup.offsetAt([47.5, 14])).toBeUndefined();
  });
});

describe('adriaOffsetLookup', () => {
  it('trifft die Gitterpunkte genau', () => {
    const lookup = adriaOffsetLookup(grid());
    expect(lookup.offsetAt([46.9, 16.1])).toBeCloseTo(0.364, 6);
    expect(lookup.offsetAt([47.9, 16.1])).toBeCloseTo(0.443, 6);
  });

  it('interpoliert zwischen den Zeilen', () => {
    const lookup = adriaOffsetLookup(grid());
    // Genau zwischen Süd (364) und Mitte (404).
    expect(lookup.offsetAt([47.15, 16.1])).toBeCloseTo(0.384, 3);
  });

  it('gibt außerhalb des Gitters undefined', () => {
    const lookup = adriaOffsetLookup(grid());
    expect(lookup.offsetAt([40, 16.1])).toBeUndefined();
    expect(lookup.offsetAt([46.9, 10])).toBeUndefined();
  });

  it('klemmt am Gitterrand statt zu mitteln', () => {
    const lookup = adriaOffsetLookup(grid());
    // Genau auf der Nordostecke: beide Nachbarzellen fehlen. Ein Mittelwert
    // über die vorhandenen Ecken würde den Wert verschieben.
    expect(lookup.offsetAt([47.9, 17.1])).toBeCloseTo(0.443, 6);
  });

  it('trägt eine halbe Zelle Zugabe über den Gitterrand hinaus', () => {
    const lookup = adriaOffsetLookup(grid());
    expect(lookup.offsetAt([48.0, 16.1])).toBeCloseTo(0.443, 6);
    expect(lookup.offsetAt([48.3, 16.1])).toBeUndefined();
  });

  it('bildet den Nord-Süd-Trend des Burgenlands ab', () => {
    const lookup = adriaOffsetLookup(grid());
    const nord = lookup.offsetAt([47.9, 16.6]) as number;
    const sued = lookup.offsetAt([46.9, 16.6]) as number;
    // Ein Festwert hätte diesen Unterschied von 8 cm verschluckt.
    expect(nord - sued).toBeCloseTo(0.079, 3);
  });
});
