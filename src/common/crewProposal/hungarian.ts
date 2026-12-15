/**
 * Minimale Zuordnung nach der Ungarischen Methode (Variante mit Potentialen):
 * jede Zeile bekommt genau eine eigene Spalte, die Summe der Kosten ist
 * minimal. Verlangt Zeilen ≤ Spalten; das Ergebnis nennt je Zeile den
 * Spaltenindex.
 *
 * Für den Einteilungsvorschlag sind die Zeilen die Positionen einer Stufe und
 * die Spalten die Kandidaten samt Ersatzspalten für „bleibt offen" — bei
 * einigen Dutzend Personen in Millisekunden gelöst (docs/einteilung-vorschlag.md).
 */
export function solveAssignment(cost: readonly (readonly number[])[]): number[] {
  const n = cost.length;
  if (n === 0) return [];
  const m = cost[0].length;
  if (m < n) throw new Error('solveAssignment: more rows than columns');

  // 1-basiert wie im klassischen Verfahren; Index 0 ist der Hilfsknoten.
  const u = new Array<number>(n + 1).fill(0);
  const v = new Array<number>(m + 1).fill(0);
  const p = new Array<number>(m + 1).fill(0); // Spalte → Zeile
  const way = new Array<number>(m + 1).fill(0);

  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Array<number>(m + 1).fill(Infinity);
    const used = new Array<boolean>(m + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = Infinity;
      let j1 = 0;
      for (let j = 1; j <= m; j++) {
        if (used[j]) continue;
        const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
        if (cur < minv[j]) {
          minv[j] = cur;
          way[j] = j0;
        }
        if (minv[j] < delta) {
          delta = minv[j];
          j1 = j;
        }
      }
      for (let j = 0; j <= m; j++) {
        if (used[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else {
          minv[j] -= delta;
        }
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0 !== 0);
  }

  const result = new Array<number>(n).fill(-1);
  for (let j = 1; j <= m; j++) {
    if (p[j] > 0) result[p[j] - 1] = j - 1;
  }
  return result;
}
