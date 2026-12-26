import { describe, expect, it } from 'vitest';
import type { AtemschutzTrupp } from './atemschutz';
import {
  buildAtemschutzHints,
  buildAtemschutzWidgetState,
  HINT_NAMES_MAX,
  NAME_MAX,
  ZIEL_MAX,
  type AtemschutzWidgetState,
} from './atemschutzWidget';
import {
  berechneStand,
  dringlichkeit,
  fortschrittProzent,
  KRITISCH_AB_MIN,
} from './atemschutzUeberwachung';
import { MAX_WIDGET_TRUPPS, WIDGET_PUSH_MAX_BYTES, widgetPushBytes } from './widgetPush';

const jetzt = new Date('2026-12-18T10:00:00Z');
const minus = (min: number) => new Date(jetzt.getTime() - min * 60_000).toISOString();

function trupp(over: Partial<AtemschutzTrupp> & { id: string }): AtemschutzTrupp {
  return {
    truppKey: over.id,
    laufendeNummer: 1,
    truppName: `Trupp ${over.id}`,
    feuerwehr: 'FF Muster',
    mitglieder: ['Max Muster', 'Erika Muster'],
    status: 'bereit',
    bereitSeit: minus(30),
    createdAt: '',
    createdBy: '',
    updatedAt: '',
    updatedBy: '',
    ...over,
  };
}

function build(trupps: AtemschutzTrupp[], canWrite = true): AtemschutzWidgetState {
  return buildAtemschutzWidgetState({
    firecallId: 'call1',
    firecallName: 'Brand Musterstraße',
    trupps,
    canWrite,
    jetzt,
  });
}

describe('buildAtemschutzWidgetState', () => {
  it('nimmt je Trupp nur die jüngste Bereitstellung', () => {
    const state = build([
      trupp({ id: 'a1', truppKey: 'k', laufendeNummer: 1, status: 'zurueck' }),
      trupp({ id: 'a2', truppKey: 'k', laufendeNummer: 2, status: 'zugeteilt' }),
    ]);
    expect(state.trupps.map((t) => t.id)).toEqual(['a2']);
  });

  it('lässt abgemeldete Trupps weg', () => {
    const state = build([trupp({ id: '1', status: 'abgemeldet' }), trupp({ id: '2' })]);
    expect(state.trupps.map((t) => t.id)).toEqual(['2']);
  });

  it('lässt zurückgekehrte Trupps weg, die schon an den Sammelplatz übergeben sind', () => {
    const state = build([
      trupp({ id: 'offen', status: 'zurueck' }),
      trupp({ id: 'uebergeben', status: 'zurueck', ueberwachungBis: minus(1) }),
    ]);
    expect(state.trupps.map((t) => t.id)).toEqual(['offen']);
  });

  it('tells which waiting teams are at the staging area', () => {
    const state = build([
      trupp({ id: 'assp', status: 'bereit' }),
      trupp({ id: 'unit', status: 'bereit', ueberwachungSeit: minus(1) }),
    ]);
    expect(state.trupps.filter((t) => t.atAssp).map((t) => t.id)).toEqual(['assp']);
  });

  it('sortiert im Einsatz nach Restzeit, dann bereit nach bereitSeit, dann zurück', () => {
    const state = build([
      trupp({ id: 'zurueck', status: 'zurueck' }),
      trupp({ id: 'spaet', status: 'bereit', bereitSeit: minus(5) }),
      trupp({ id: 'frueh', status: 'zugeteilt', bereitSeit: minus(40) }),
      trupp({ id: 'lang', status: 'imEinsatz', abmarschZeit: minus(2), druckAbmarsch: 300 }),
      trupp({ id: 'knapp', status: 'imEinsatz', abmarschZeit: minus(20), druckAbmarsch: 300 }),
    ]);
    expect(state.trupps.map((t) => t.id)).toEqual(['knapp', 'lang', 'frueh', 'spaet', 'zurueck']);
  });

  it('rechnet die Zeitpunkte eines Trupps im Einsatz wie die Karte', () => {
    const t = trupp({ id: '1', status: 'imEinsatz', abmarschZeit: minus(10), druckAbmarsch: 300 });
    const stand = berechneStand(t, jetzt)!;
    const [w] = build([t]).trupps;
    const rueckzugAt = Date.parse(stand.rueckzugZeit);
    expect(w.abmarschAt).toBe(Date.parse(minus(10)));
    expect(w.rueckzugAt).toBe(rueckzugAt);
    expect(w.kritischAt).toBe(rueckzugAt - KRITISCH_AB_MIN * 60_000);
    expect(w.achtungAt).toBe(Math.round(rueckzugAt - (stand.erwarteteDauerMin / 3) * 60_000));
    expect(w.dringlichkeit).toBe(dringlichkeit(stand));
    expect(w.fortschritt).toBe(Math.round(fortschrittProzent(stand)));
    expect(w.rueckzugSeit).toBeUndefined();
  });

  it('setzt nach angetretenem Rückzug rueckzugSeit statt der Farbzeitpunkte', () => {
    const [w] = build([
      trupp({
        id: '1',
        status: 'imEinsatz',
        abmarschZeit: minus(20),
        druckAbmarsch: 300,
        abfragen: [{ zeitpunkt: minus(3), druck: 150, rueckzug: true }],
      }),
    ]).trupps;
    expect(w.rueckzugSeit).toBe(Date.parse(minus(3)));
    expect(w.achtungAt).toBeUndefined();
    expect(w.kritischAt).toBeUndefined();
    expect(w.dringlichkeit).toBe('achtung');
  });

  it('schickt während einer Pause keine Zielzeiten, sondern pausiertSeit', () => {
    // Der Countdown auf dem Startbildschirm liefe sonst weiter, obwohl der
    // Trupp keine Luft verbraucht.
    const [w] = build([
      trupp({
        id: '1',
        status: 'imEinsatz',
        abmarschZeit: minus(20),
        druckAbmarsch: 300,
        abfragen: [
          { zeitpunkt: minus(9), amZiel: true },
          { zeitpunkt: minus(5), pause: 'start' },
        ],
      }),
    ]).trupps;
    expect(w.amZielSeit).toBe(Date.parse(minus(9)));
    expect(w.pausiertSeit).toBe(Date.parse(minus(5)));
    expect(w.rueckzugAt).toBeUndefined();
    expect(w.achtungAt).toBeUndefined();
    expect(w.kritischAt).toBeUndefined();
    expect(w.dringlichkeit).toBeDefined();
  });

  it('nimmt als Druck die jüngste Abfrage mit Druck, sonst den Abmarschdruck', () => {
    const [mitAbfrage] = build([
      trupp({
        id: '1',
        status: 'imEinsatz',
        abmarschZeit: minus(20),
        druckAbmarsch: 300,
        abfragen: [
          { zeitpunkt: minus(10), druck: 220 },
          { zeitpunkt: minus(5), bemerkung: 'starke Verrauchung' },
        ],
      }),
    ]).trupps;
    expect(mitAbfrage.druck).toBe(220);
    expect(mitAbfrage.druckAt).toBe(Date.parse(minus(10)));

    const [ohne] = build([
      trupp({ id: '2', status: 'imEinsatz', abmarschZeit: minus(4), druckAbmarsch: 290 }),
    ]).trupps;
    expect(ohne.druck).toBe(290);
    expect(ohne.druckAt).toBe(Date.parse(minus(4)));

    const [keiner] = build([trupp({ id: '3' })]).trupps;
    expect(keiner.druck).toBeUndefined();
    expect(keiner.druckAt).toBeUndefined();
  });

  it('liefert im Einsatz den Verbrauch, damit das Widget den Druck fortschreibt', () => {
    const t = trupp({
      id: '1',
      status: 'imEinsatz',
      abmarschZeit: minus(20),
      druckAbmarsch: 300,
      abfragen: [{ zeitpunkt: minus(10), druck: 220 }],
    });
    const stand = berechneStand(t, jetzt)!;
    const [w] = build([t]).trupps;
    expect(w.barProMin).toBe(Math.round(stand.verbrauch.barProMin * 100) / 100);
    expect(w.barProMin).toBeGreaterThan(0);
    // Fortgeschrieben ab genau dem Punkt, von dem auch die Karte rechnet.
    expect(w.druck).toBe(stand.letzterPunkt.druck);
    expect(w.druckAt).toBe(Date.parse(stand.letzterPunkt.zeitpunkt));
    // Ausgangswert des Widgets: der vermutete Druck der Karte zu `generatedAt`.
    expect(w.vermutet).toBe(Math.round(stand.vermuteterDruck));
  });

  it('rechnet eine beendete Pause nicht als Atemzeit, wie die Karte', () => {
    const t = trupp({
      id: '1',
      status: 'imEinsatz',
      abmarschZeit: minus(30),
      druckAbmarsch: 300,
      abfragen: [
        { zeitpunkt: minus(20), druck: 240 },
        { zeitpunkt: minus(15), pause: 'start' },
        { zeitpunkt: minus(5), pause: 'ende' },
      ],
    });
    const stand = berechneStand(t, jetzt)!;
    const [w] = build([t]).trupps;
    expect(w.vermutet).toBe(Math.round(stand.vermuteterDruck));
    // Linear ab der Messung wäre zehn Minuten Verbrauch zu viel.
    const linear = 240 - w.barProMin! * 20;
    expect(w.vermutet!).toBeGreaterThan(Math.round(linear));
  });

  it('friert den vermuteten Druck während einer Pause ein', () => {
    const t = trupp({
      id: '1',
      status: 'imEinsatz',
      abmarschZeit: minus(20),
      druckAbmarsch: 300,
      abfragen: [
        { zeitpunkt: minus(10), druck: 240 },
        { zeitpunkt: minus(5), pause: 'start' },
      ],
    });
    const stand = berechneStand(t, jetzt)!;
    const [w] = build([t]).trupps;
    expect(w.vermutet).toBe(Math.round(stand.vermuteterDruck));
    expect(w.druck).toBe(240);
    // Ohne Verbrauch schreibt das Widget nichts fort.
    expect(w.barProMin).toBeUndefined();
  });

  it('schreibt ohne Abmarschdruck vom angenommenen Fülldruck fort, wie die Karte', () => {
    const t = trupp({ id: '1', status: 'imEinsatz', abmarschZeit: minus(5) });
    const stand = berechneStand(t, jetzt)!;
    const [w] = build([t]).trupps;
    expect(w.druck).toBe(stand.startdruck);
    expect(w.druckAt).toBe(Date.parse(minus(5)));
    expect(w.barProMin).toBeGreaterThan(0);
  });

  it('liefert außerhalb des Einsatzes keinen Verbrauch', () => {
    const [w] = build([trupp({ id: '1', status: 'zurueck', druckAbmarsch: 300 })]).trupps;
    expect(w.barProMin).toBeUndefined();
    expect(w.vermutet).toBeUndefined();
  });

  it('nimmt als Ziel das Einsatzziel, sonst den Auftrag', () => {
    const state = build([
      trupp({ id: '1', einsatzziel: 'OG 2', auftrag: 'Menschenrettung' }),
      trupp({ id: '2', auftrag: 'Brandbekämpfung' }),
      trupp({ id: '3', einsatzziel: '  ' }),
    ]);
    const byId = Object.fromEntries(state.trupps.map((t) => [t.id, t]));
    expect(byId['1'].ziel).toBe('OG 2');
    expect(byId['2'].ziel).toBe('Brandbekämpfung');
    expect(byId['3']).not.toHaveProperty('ziel');
  });

  it('behält bei mehr als acht Trupps die dringlichsten und zählt den Rest', () => {
    const trupps = Array.from({ length: 10 }, (_, i) =>
      trupp({
        id: `t${i}`,
        status: 'imEinsatz',
        abmarschZeit: minus(i * 2),
        druckAbmarsch: 300,
      }),
    );
    const state = build(trupps);
    expect(state.trupps).toHaveLength(MAX_WIDGET_TRUPPS);
    expect(state.more).toBe(2);
    expect(state.trupps.map((t) => t.id)).not.toContain('t0');
    expect(state.trupps.map((t) => t.id)).not.toContain('t1');
    expect(state.trupps[0].id).toBe('t9');
  });

  it('reicht canWrite durch und nennt den Trupp wie die Karte', () => {
    const state = build([trupp({ id: '1' })], false);
    expect(state.canWrite).toBe(false);
    expect(state.trupps[0].name).toBe('FF Muster Trupp 1');
    expect(state).toMatchObject({
      firecallId: 'call1',
      firecallName: 'Brand Musterstraße',
      generatedAt: jetzt.getTime(),
      more: 0,
    });
  });

  it('kürzt Ziel und Namen und bleibt mit acht Trupps unter der FCM-Grenze', () => {
    const lang = 'Ä'.repeat(60);
    const trupps = Array.from({ length: 8 }, (_, i) =>
      trupp({
        id: `trupp-id-mit-zwanzig-${i}`,
        feuerwehr: `Freiwillige Feuerwehr Musterort an der Leitha ${i}`,
        truppName: 'Atemschutztrupp Nummer eins',
        status: 'imEinsatz',
        abmarschZeit: minus(10),
        druckAbmarsch: 300,
        abfragen: [{ zeitpunkt: minus(5), druck: 250, rueckzug: true }],
        einsatzziel: lang,
      }),
    );
    const state = buildAtemschutzWidgetState({
      firecallId: 'firecall-id-0123456789',
      firecallName: 'Ö'.repeat(200),
      trupps,
      canWrite: true,
      jetzt,
    });
    expect(state.trupps).toHaveLength(8);
    for (const t of state.trupps) {
      expect(t.ziel).toHaveLength(ZIEL_MAX);
      expect(t.name.length).toBeLessThanOrEqual(NAME_MAX);
    }
    expect(widgetPushBytes('atemschutz', state.firecallId, state)).toBeLessThan(
      WIDGET_PUSH_MAX_BYTES,
    );
  });

  it('lässt weitere Trupps weg, wenn die Nachricht sonst zu groß würde', () => {
    // Lange IDs kürzt niemand — dann muss die Liste kürzer werden.
    const trupps = Array.from({ length: 8 }, (_, i) =>
      trupp({ id: `${'x'.repeat(600)}${i}`, status: 'bereit', bereitSeit: minus(i) }),
    );
    const state = build(trupps);
    expect(state.trupps.length).toBeLessThan(8);
    expect(state.more).toBe(8 - state.trupps.length);
    expect(widgetPushBytes('atemschutz', state.firecallId, state)).toBeLessThanOrEqual(
      WIDGET_PUSH_MAX_BYTES,
    );
  });
});

describe('buildAtemschutzHints', () => {
  it('liefert Namen, Feuerwehren und Einheiten ohne Doppelte, eigene Feuerwehr zuerst', () => {
    const hints = buildAtemschutzHints({
      names: ['Max Muster', 'max muster', ' ', 'Eva Beispiel'],
      feuerwehr: 'FF Neusiedl',
      trupps: [
        trupp({ id: 'a', feuerwehr: 'FF Weiden', entsendetAn: 'TLF' }),
        trupp({ id: 'b', feuerwehr: 'FF Neusiedl', entsendetAn: 'RLF' }),
      ],
      einheiten: ['RLF', 'KDO'],
      einheit: 'KDO',
    });
    expect(hints).toEqual({
      names: ['Max Muster', 'Eva Beispiel'],
      feuerwehren: ['FF Neusiedl', 'FF Weiden'],
      einheiten: ['RLF', 'KDO', 'TLF'],
      einheit: 'KDO',
    });
  });

  it('begrenzt die Namen und lässt eine leere Einheit weg', () => {
    const names = Array.from({ length: HINT_NAMES_MAX + 5 }, (_, i) => `Person ${i}`);
    const hints = buildAtemschutzHints({ names, feuerwehr: '', trupps: [], einheiten: [] });
    expect(hints.names).toHaveLength(HINT_NAMES_MAX);
    expect(hints.einheit).toBeUndefined();
    expect(hints.feuerwehren).toEqual([]);
  });
});
