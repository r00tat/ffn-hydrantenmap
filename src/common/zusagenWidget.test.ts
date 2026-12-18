import { describe, expect, it } from 'vitest';
import type { CrewAssignment, Fzg } from '../components/firebase/firestore';
import { BUILTIN_CREW_FUNKTIONEN } from './crewFunktionen';
import type { EinteilungRules } from './crewProposal/einteilungRules';
import { widgetPushBytes } from './widgetPush';
import {
  buildZusagenWidgetState,
  emptyZusagenWidgetState,
  zusagenCrew,
} from './zusagenWidget';

const NOW = Date.parse('2026-12-18T10:05:00.000Z');
const ALARM = Date.parse('2026-12-18T10:00:00.000Z');

function person(id: string, name: string, over: Partial<CrewAssignment> = {}): CrewAssignment {
  return {
    id,
    recipientId: `r-${id}`,
    name,
    vehicleId: null,
    vehicleName: '',
    funktion: 'Feuerwehrmann',
    source: 'alarm',
    ...over,
  };
}

function vehicle(id: string, name: string, over: Partial<Fzg> = {}): Fzg {
  return { id, name, type: 'vehicle', ...over } as Fzg;
}

const rules: EinteilungRules = {
  stages: [
    { funktion: 'Gruppenkommandant', qualifications: [{ shortForm: 'GK' }] },
    { funktion: 'Maschinist', qualifications: [{ shortForm: 'MA' }] },
  ],
  vehicles: [
    {
      vehicleName: 'RLF',
      positions: [{ funktion: 'Gruppenkommandant' }, { funktion: 'Maschinist' }],
      seats: 9,
    },
    { vehicleName: 'TLF', positions: [{ funktion: 'Maschinist' }], seats: 3 },
  ],
};

const base = {
  firecallId: 'call1',
  firecallName: 'Brand Musterstraße',
  alarmAt: ALARM,
  canWrite: true,
  funktionen: BUILTIN_CREW_FUNKTIONEN,
  rules,
  dispatchOrder: { name: 'B1', vehicles: ['TLF', 'RLF'] },
  now: NOW,
};

const qual = (shortForm: string, order: number) => ({
  id: shortForm,
  shortForm,
  name: shortForm,
  order,
  backgroundColor: '#000000',
  color: '#ffffff',
});

describe('buildZusagenWidgetState', () => {
  it('reiht Fahrzeuge nach der Ausrückeordnung und Personen nach Fahrzeug, dann Namen', () => {
    const state = buildZusagenWidgetState({
      ...base,
      vehicles: [vehicle('v1', 'RLF'), vehicle('v2', 'TLF')],
      crew: [
        person('p1', 'Zoe Muster', { vehicleId: 'v1', vehicleName: 'RLF', funktion: 'Maschinist' }),
        person('p2', 'Anna Beispiel'),
        person('p3', 'Max Muster', {
          vehicleId: 'v1',
          vehicleName: 'RLF',
          funktion: 'Gruppenkommandant',
          qualifications: [qual('MA', 2), qual('GK', 1)],
        }),
        person('p4', 'Berta Probe', { vehicleId: 'v2', vehicleName: 'TLF' }),
      ],
    });
    expect(state.vehicles.map((v) => v.name)).toEqual(['TLF', 'RLF']);
    expect(state.persons).toEqual([
      { id: 'p4', name: 'Berta Probe', v: 0 },
      { id: 'p1', name: 'Zoe Muster', v: 1, f: 'MA' },
      { id: 'p3', name: 'Max Muster', v: 1, f: 'GK', q: 'GK MA' },
      { id: 'p2', name: 'Anna Beispiel' },
    ]);
    expect(state.more).toBe(0);
  });

  it('fasst die Besatzung je Fahrzeug zusammen und nennt fehlende Funktionen', () => {
    const state = buildZusagenWidgetState({
      ...base,
      vehicles: [vehicle('v1', 'RLF')],
      crew: [
        person('p1', 'A', { vehicleId: 'v1', funktion: 'Maschinist' }),
        person('p2', 'B', { vehicleId: 'v1', funktion: 'Atemschutzträger' }),
        person('p3', 'C', { vehicleId: 'v1', funktion: 'Atemschutzträger' }),
      ],
    });
    expect(state.vehicles).toEqual([
      { id: 'v1', name: 'RLF', summary: '3/9 MA ATS×2', missing: 'GK' },
    ]);
  });

  it('nennt nur Positionen aus der Regel des Fahrzeugs, mit Fehlmenge', () => {
    const withAts: EinteilungRules = {
      ...rules,
      vehicles: [
        {
          vehicleName: 'RLF',
          positions: [{ funktion: 'Maschinist' }, { funktion: 'Atemschutzträger', count: 4 }],
          seats: 9,
        },
        { vehicleName: 'KDO', positions: [{ funktion: 'Maschinist' }], seats: 3 },
      ],
    };
    const state = buildZusagenWidgetState({
      ...base,
      rules: withAts,
      vehicles: [vehicle('v1', 'RLF'), vehicle('v2', 'KDO'), vehicle('v3', 'LFA')],
      crew: [
        person('p1', 'A', { vehicleId: 'v1', funktion: 'Maschinist' }),
        person('p2', 'B', { vehicleId: 'v1', funktion: 'Atemschutzträger' }),
        person('p3', 'C', { vehicleId: 'v2', funktion: 'Maschinist' }),
      ],
    });
    const byName = Object.fromEntries(state.vehicles.map((v) => [v.name, v]));
    // RLF: kein GK verlangt, drei ATS fehlen.
    expect(byName.RLF.missing).toBe('ATS×3');
    // KDO verlangt nur MA: kein ATS, kein GK als fehlend.
    expect(byName.KDO).not.toHaveProperty('missing');
    // Ohne Regel für das Fahrzeug fehlt nichts.
    expect(byName.LFA).not.toHaveProperty('missing');
  });

  it('zählt eine ersetzende Funktion für die ersetzte Position', () => {
    const replacing: EinteilungRules = {
      ...rules,
      stages: [
        { funktion: 'Einsatzleiter', qualifications: [{ shortForm: 'EL' }], replaces: ['Gruppenkommandant'] },
      ],
    };
    const state = buildZusagenWidgetState({
      ...base,
      rules: replacing,
      vehicles: [vehicle('v1', 'RLF')],
      crew: [
        person('p1', 'A', { vehicleId: 'v1', funktion: 'Maschinist' }),
        person('p2', 'B', { vehicleId: 'v1', funktion: 'Einsatzleiter' }),
      ],
    });
    expect(state.vehicles[0]).not.toHaveProperty('missing');
  });

  it('lässt missing ganz weg, wenn nichts fehlt', () => {
    const state = buildZusagenWidgetState({
      ...base,
      vehicles: [vehicle('v1', 'RLF')],
      crew: [
        person('p1', 'A', { vehicleId: 'v1', funktion: 'Maschinist' }),
        person('p2', 'B', { vehicleId: 'v1', funktion: 'Atemschutzträger' }),
        person('p3', 'C', { vehicleId: 'v1', funktion: 'Gruppenkommandant' }),
      ],
    });
    expect(state.vehicles[0]).not.toHaveProperty('missing');
    expect(JSON.stringify(state)).not.toContain('null');
  });

  it('übergeht gelöschte Fahrzeuge und Anhänger; ihre Besatzung gilt als nicht eingeteilt', () => {
    const state = buildZusagenWidgetState({
      ...base,
      vehicles: [
        vehicle('v1', 'RLF', { deleted: true }),
        vehicle('v2', 'Anhänger', { kategorie: 'anhaenger' }),
      ],
      crew: [person('p1', 'A', { vehicleId: 'v1' })],
    });
    expect(state.vehicles).toEqual([]);
    expect(state.persons).toEqual([{ id: 'p1', name: 'A' }]);
  });

  it('kürzt Einsatz- und Personennamen', () => {
    const state = buildZusagenWidgetState({
      ...base,
      firecallName: 'x'.repeat(80),
      vehicles: [],
      crew: [person('p1', 'y'.repeat(50))],
    });
    expect(state.firecallName).toHaveLength(60);
    expect(state.persons[0].name).toHaveLength(30);
  });

  it('zeigt höchstens 60 Personen und zählt den Rest in more', () => {
    const crew = Array.from({ length: 70 }, (_, i) =>
      person(`p${i}`, `P${String(i).padStart(2, '0')}`),
    );
    const state = buildZusagenWidgetState({ ...base, rules: undefined, vehicles: [], crew });
    expect(state.persons).toHaveLength(60);
    expect(state.more).toBe(10);
  });

  it('bleibt unter 3800 Bytes und lässt zuerst die ohne Fahrzeug weg', () => {
    const crew = [
      person('assigned-person-with-a-long-id', 'Eingeteilt Muster', { vehicleId: 'v1' }),
      ...Array.from({ length: 59 }, (_, i) =>
        person(`unassigned-person-with-a-really-long-id-${i}`, `Person Nummer ${i} Muster`, {
          qualifications: [qual('ATS', 1), qual('MA', 2), qual('GK', 3)],
        }),
      ),
    ];
    const state = buildZusagenWidgetState({ ...base, vehicles: [vehicle('v1', 'RLF')], crew });
    expect(widgetPushBytes('zusagen', 'call1', state)).toBeLessThanOrEqual(3800);
    expect(state.persons[0].id).toBe('assigned-person-with-a-long-id');
    expect(state.persons.length + state.more).toBe(60);
    expect(state.more).toBeGreaterThan(0);
  });

  it('kürzt bei sehr vielen Fahrzeugen auch ohne Personen: erst Details, dann Fahrzeuge', () => {
    const vehicles = Array.from({ length: 80 }, (_, i) =>
      vehicle(`vehicle-with-a-long-id-${i}`, `Fahrzeug mit langem Namen ${i}`),
    );
    const crew = vehicles.map((v, i) =>
      person(`p${i}`, `Person ${i}`, { vehicleId: v.id!, funktion: 'Maschinist' }),
    );
    const state = buildZusagenWidgetState({
      ...base,
      dispatchOrder: undefined,
      vehicles,
      crew,
    });
    expect(widgetPushBytes('zusagen', 'call1', state)).toBeLessThanOrEqual(3800);
    expect(state.persons).toEqual([]);
    expect(state.more).toBe(80);
    expect(state.vehicles.length).toBeGreaterThan(0);
    expect(state.vehicles.length).toBeLessThan(80);
    // Reihenfolge bleibt, es fallen die hinteren weg.
    expect(state.vehicles[0].id).toBe('vehicle-with-a-long-id-0');
    // Ohne Details: nur die Zahl, kein missing.
    for (const v of state.vehicles) {
      expect(v.summary).toBe('1');
      expect(v).not.toHaveProperty('missing');
    }
    expect(state.functions.length).toBeGreaterThan(0);
  });

  it('nimmt den Fahrzeugen nur die Details, wenn das reicht', () => {
    const vehicles = Array.from({ length: 30 }, (_, i) =>
      vehicle(`vehicle-with-a-long-id-${i}`, `Fahrzeug mit langem Namen ${i}`),
    );
    const funktionen = Array.from({ length: 12 }, (_, i) => ({
      ...BUILTIN_CREW_FUNKTIONEN[0],
      id: `funktion-${i}`,
      shortForm: `F${i}`,
      name: `Funktion ${i}`,
    }));
    const rulesWithPositions: EinteilungRules = {
      ...rules,
      vehicles: vehicles.map((v) => ({
        vehicleName: v.name,
        positions: funktionen.map((f) => ({ funktion: f.id })),
      })),
    };
    const state = buildZusagenWidgetState({
      ...base,
      funktionen,
      rules: rulesWithPositions,
      dispatchOrder: undefined,
      vehicles,
      crew: [],
    });
    expect(widgetPushBytes('zusagen', 'call1', state)).toBeLessThanOrEqual(3800);
    expect(state.vehicles).toHaveLength(30);
    expect(state.vehicles.every((v) => v.missing === undefined)).toBe(true);
  });

  it('beschriftet den Vorschlag nach dem Modus und lässt ihn ohne Regeln weg', () => {
    const vehicles = [vehicle('v1', 'RLF'), vehicle('v2', 'TLF')];
    const crew = [person('p1', 'A', { qualifications: [qual('MA', 1)] })];
    expect(buildZusagenWidgetState({ ...base, vehicles, crew }).proposeLabel).toBe('vorschlag');
    // Niemand mehr für eine Position da → der nächste Druck füllt Sitzplätze.
    expect(
      buildZusagenWidgetState({ ...base, vehicles, crew: [person('p1', 'A')] }).proposeLabel,
    ).toBe('auffuellen');
    expect(
      buildZusagenWidgetState({ ...base, rules: undefined, vehicles, crew }),
    ).not.toHaveProperty('proposeLabel');
    expect(
      buildZusagenWidgetState({ ...base, rules: { stages: [], vehicles: [] }, vehicles, crew }),
    ).not.toHaveProperty('proposeLabel');
  });

  it('liefert die sichtbaren Funktionen für das Popup', () => {
    const funktionen = [
      ...BUILTIN_CREW_FUNKTIONEN,
      { id: 'custom1', name: 'Lotse', shortForm: 'LO', hidden: true, builtin: false },
    ];
    const state = buildZusagenWidgetState({ ...base, funktionen, vehicles: [], crew: [] });
    expect(state.functions).toContainEqual({ id: 'Maschinist', short: 'MA' });
    expect(state.functions.some((f) => f.id === 'custom1')).toBe(false);
  });

  it('blendet ausgeblendete Empfänger (Tablets) aus', () => {
    const state = buildZusagenWidgetState({
      ...base,
      rules: { ...rules, hiddenRecipients: ['Tablet Halle'] },
      vehicles: [],
      crew: [person('p1', 'Tablet Halle'), person('p2', 'Anna Beispiel')],
    });
    expect(state.persons.map((p) => p.id)).toEqual(['p2']);
  });
});

describe('zusagenCrew', () => {
  it('führt Duplikate derselben Person zusammen', () => {
    const crew = zusagenCrew(
      [person('p1', 'Max Muster'), person('p2', 'Max Muster', { recipientId: 'r-p1' })],
      undefined,
    );
    expect(crew).toHaveLength(1);
  });
});

describe('emptyZusagenWidgetState', () => {
  it('liefert einen leeren Stand ohne Einsatz', () => {
    expect(emptyZusagenWidgetState(NOW)).toEqual({
      firecallId: '',
      firecallName: '',
      alarmAt: 0,
      generatedAt: NOW,
      canWrite: false,
      vehicles: [],
      persons: [],
      functions: [],
      more: 0,
    });
  });
});
