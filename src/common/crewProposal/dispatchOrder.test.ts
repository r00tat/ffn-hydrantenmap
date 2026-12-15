import { describe, expect, it } from 'vitest';
import {
  dispatchContext,
  sanitizeDispatchOrders,
  selectDispatchOrder,
  sortByDispatchOrder,
  type DispatchOrder,
} from './dispatchOrder';

const standard: DispatchOrder = { id: 's', name: 'Standard', levels: [], vehicles: ['KDTFA', 'TLFA'] };
const b3: DispatchOrder = { id: 'b3', name: 'B3', levels: ['B3', 'B4'], vehicles: ['RLFA', 'TLFA'] };
const b3Ueber: DispatchOrder = {
  id: 'b3u',
  name: 'B3 überörtlich',
  levels: ['B3'],
  ueberoertlich: true,
  vehicles: ['TLFA', 'TMB'],
};
const ueber: DispatchOrder = {
  id: 'u',
  name: 'Überörtlich',
  levels: [],
  ueberoertlich: true,
  vehicles: ['KDTFA'],
};

describe('selectDispatchOrder', () => {
  const orders = [standard, b3, b3Ueber, ueber];

  it('nimmt die genaueste passende Regel', () => {
    expect(selectDispatchOrder(orders, { level: 'B3', ueberoertlich: true })?.id).toBe('b3u');
    expect(selectDispatchOrder(orders, { level: 'B3', ueberoertlich: false })?.id).toBe('b3');
    expect(selectDispatchOrder(orders, { level: 'B4', ueberoertlich: true })?.id).toBe('b3');
    expect(selectDispatchOrder(orders, { level: 'T1', ueberoertlich: true })?.id).toBe('u');
  });

  it('fällt auf die Regel für alle zurück', () => {
    expect(selectDispatchOrder(orders, { level: 'T1', ueberoertlich: false })?.id).toBe('s');
    expect(selectDispatchOrder(orders, { level: null, ueberoertlich: false })?.id).toBe('s');
  });

  it('liefert ohne passende Regel nichts', () => {
    expect(selectDispatchOrder([b3], { level: 'T1', ueberoertlich: false })).toBeUndefined();
    expect(selectDispatchOrder([], { level: 'B3', ueberoertlich: false })).toBeUndefined();
  });

  it('nimmt bei gleicher Genauigkeit die obere', () => {
    const second = { ...b3, id: 'b3-2' };
    expect(selectDispatchOrder([b3, second], { level: 'B3', ueberoertlich: false })?.id).toBe('b3');
  });
});

describe('dispatchContext', () => {
  const station = { lat: 47.9484, lng: 16.8484 };
  const nearby = { lat: 47.9455, lng: 16.8425 }; // im Ort
  const neighbour = { lat: 47.915, lng: 16.89 }; // rund 5 km entfernt
  const square = [
    { lat: 47.94, lng: 16.835 },
    { lat: 47.94, lng: 16.862 },
    { lat: 47.958, lng: 16.862 },
    { lat: 47.958, lng: 16.835 },
  ];

  it('ist örtlich, wenn der eigene Ort hinter der Stufe noch einmal steht — an jeder Stelle', () => {
    for (const text of [
      'Neusiedl am See/SA1/B2/Müllraumbrand/Neusiedl am See/Pionierweg/1/+Polizei',
      'Neusiedl am See/SA1/B1/Neusiedl am See/Deggendorfstraße/Strohballenbrand',
      'Neusiedl am See/SA1/B1/Mistkübelbrand/Seestraße/Neusiedl am See/Seestraße',
    ]) {
      // Auch wenn die Koordinaten weit weg lägen: Der Text entscheidet.
      expect(dispatchContext(text, { position: neighbour, station })).toMatchObject({
        ueberoertlich: false,
        basis: 'text',
      });
    }
  });

  it('nimmt ohne eigenen Ort im Text das Einsatzgebiet', () => {
    const bma = 'Neusiedl am See/SA1/BMA/Hotel Beispiel/Seestraße/40';
    expect(dispatchContext(bma, { position: nearby, station })).toEqual({
      level: 'BMA',
      ueberoertlich: false,
      basis: 'radius',
    });
    const b3 = 'Neusiedl am See/Sirene/B3/Gebäudebrand/Weiden am See/Neustift/1/+Polizei';
    expect(dispatchContext(b3, { position: neighbour, station })).toEqual({
      level: 'B3',
      ueberoertlich: true,
      basis: 'radius',
    });
    // Ein gezeichnetes Polygon gilt vor dem Umkreis.
    const east = { lat: 47.9484, lng: 16.8685 };
    expect(dispatchContext(bma, { position: east, station, area: { polygon: square } })).toEqual({
      level: 'BMA',
      ueberoertlich: true,
      basis: 'area',
    });
  });

  it('gilt ohne eigenen Ort und ohne Koordinaten als örtlich', () => {
    expect(
      dispatchContext('Neusiedl am See/Sirene/B3/Gebäudebrand/Weiden am See/Neustift/1'),
    ).toEqual({ level: 'B3', ueberoertlich: false, basis: 'none' });
    expect(dispatchContext('B2 Zimmerbrand Hauptplatz')).toEqual({
      level: 'B2',
      ueberoertlich: false,
      basis: 'none',
    });
    expect(dispatchContext('')).toEqual({ level: null, ueberoertlich: false, basis: 'none' });
  });

  it('nimmt bei Freitext die Koordinaten', () => {
    expect(dispatchContext('Nachalarmierung B2', { position: neighbour, station })).toMatchObject({
      level: 'B2',
      ueberoertlich: true,
      basis: 'radius',
    });
  });
});

describe('sanitizeDispatchOrders', () => {
  it('bereinigt Namen, Stufen und Fahrzeuge und vergibt fehlende IDs', () => {
    const [order] = sanitizeDispatchOrders([
      { name: ' B3 ', levels: ['b3', 'B3', ' '], ueberoertlich: 'x', vehicles: [' RLFA ', 'RLFA', ''] },
      'kaputt',
    ]);
    expect(order).toMatchObject({ name: 'B3', levels: ['B3'], vehicles: ['RLFA'] });
    expect(order.id).toBeTruthy();
    expect(order).not.toHaveProperty('ueberoertlich');
  });

  it('übernimmt überörtlich nur als Ja/Nein', () => {
    expect(sanitizeDispatchOrders([{ id: 'a', name: 'A', levels: [], vehicles: [], ueberoertlich: false }])[0])
      .toEqual({ id: 'a', name: 'A', levels: [], vehicles: [], ueberoertlich: false });
  });

  it('vergibt doppelte IDs nicht zweimal', () => {
    const orders = sanitizeDispatchOrders([
      { id: 'a', name: 'A', levels: [], vehicles: [] },
      { id: 'a', name: 'B', levels: [], vehicles: [] },
    ]);
    expect(new Set(orders.map((o) => o.id)).size).toBe(2);
  });
});

describe('sortByDispatchOrder', () => {
  it('stellt die Fahrzeuge der Regel nach vorne, die übrigen bleiben in ihrer Reihenfolge', () => {
    const names = ['KDTFA', 'RLFA', 'TLFA', 'SRF', 'WLF'];
    expect(sortByDispatchOrder(names, (n) => n, b3)).toEqual(['RLFA', 'TLFA', 'KDTFA', 'SRF', 'WLF']);
    expect(sortByDispatchOrder(names, (n) => n, undefined)).toEqual(names);
  });
});
