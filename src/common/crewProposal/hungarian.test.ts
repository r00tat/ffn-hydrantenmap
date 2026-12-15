import { describe, expect, it } from 'vitest';
import { solveAssignment } from './hungarian';

describe('solveAssignment', () => {
  it('findet das Optimum einer quadratischen Matrix', () => {
    // Optimum: 0→1, 1→0, 2→2 mit 1 + 2 + 2 = 5
    expect(
      solveAssignment([
        [4, 1, 3],
        [2, 0, 5],
        [3, 2, 2],
      ]),
    ).toEqual([1, 0, 2]);
  });

  it('ordnet bei mehr Spalten als Zeilen jede Zeile einer eigenen Spalte zu', () => {
    expect(
      solveAssignment([
        [5, 1, 9],
        [1, 5, 9],
      ]),
    ).toEqual([1, 0]);
  });

  it('weicht einer teuren Spalte aus, auch wenn eine Zeile dafür mehr zahlt', () => {
    // Zeile 0 bekäme Spalte 0 billig, Zeile 1 kann aber nur Spalte 0 günstig.
    expect(
      solveAssignment([
        [1, 2],
        [1, 100],
      ]),
    ).toEqual([1, 0]);
  });

  it('liefert für eine leere Matrix nichts', () => {
    expect(solveAssignment([])).toEqual([]);
  });

  it('lehnt mehr Zeilen als Spalten ab', () => {
    expect(() => solveAssignment([[1], [2]])).toThrow();
  });
});
