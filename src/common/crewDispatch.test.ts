import { describe, expect, it } from 'vitest';
import { dispatchVehicles } from './crewDispatch';

describe('dispatchVehicles', () => {
  const catalogue = [{ name: 'KDTFA' }, { name: 'TLFA 4000' }, { name: 'RLFA 3000/100' }];

  it('markiert die Fahrzeuge, die schon im Einsatz sind', () => {
    const result = dispatchVehicles(catalogue, [
      { id: 'v1', name: 'TLFA 4000' },
    ]);
    expect(result.map((v) => [v.name, v.active, v.vehicle?.id])).toEqual([
      ['KDTFA', false, undefined],
      ['TLFA 4000', true, 'v1'],
      ['RLFA 3000/100', false, undefined],
    ]);
  });

  it('hängt Einsatzfahrzeuge außerhalb des Katalogs hinten an', () => {
    const result = dispatchVehicles(catalogue, [
      { id: 'x', name: 'LF Nachbarwehr' },
    ]);
    expect(result[3]).toMatchObject({
      name: 'LF Nachbarwehr',
      active: true,
      inCatalogue: false,
    });
  });

  it('nimmt bei gleichem Namen das erste Einsatzfahrzeug', () => {
    const result = dispatchVehicles(catalogue, [
      { id: 'a', name: 'KDTFA' },
      { id: 'b', name: 'KDTFA' },
    ]);
    expect(result[0].vehicle?.id).toBe('a');
    expect(result.filter((v) => v.name === 'KDTFA')).toHaveLength(2);
  });
});
