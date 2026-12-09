import { describe, expect, it } from 'vitest';
import type { BlaulichtSmsAlarm } from './blaulichtsms';
import {
  extractAlarmLevel,
  findRelatedAlarms,
  isSameIncident,
  locationWords,
  pickPrimaryAlarm,
} from './alarmMatch';

const BASE = new Date('2026-12-07T02:40:00.000Z').getTime();

function alarm(
  id: string,
  text: string,
  minutes: number,
  coords?: { lat: number; lon: number },
): BlaulichtSmsAlarm {
  return {
    productType: 'ALARM',
    customerId: 'c',
    customerName: 'FF',
    alarmId: id,
    scenarioId: null,
    indexNumber: 0,
    alarmGroups: [],
    alarmDate: new Date(BASE + minutes * 60_000).toISOString(),
    endDate: '',
    authorName: '',
    alarmText: text,
    audioUrl: null,
    needsAcknowledgement: false,
    usersAlertedCount: 0,
    geolocation: coords
      ? {
          coordinates: coords,
          positionSetByAuthor: false,
          radius: null,
          distance: null,
          duration: null,
          address: null,
        }
      : null,
    coordinates: null,
    recipients: [],
  };
}

const WEIDEN = { lat: 47.92614, lon: 16.87014 };
const THERME = { lat: 47.80831, lon: 16.91891 };
const FW_HAUS = { lat: 47.948426, lon: 16.848425 };

const B3_SIRENE =
  'Neusiedl am See/Sirene/B3/Gebäudebrand/Weiden am See/Neustift/1/+Polizei\n\n+ DLK/TMB\n\nBrandeinsatz';
const B3_SA6 =
  'Neusiedl am See/SA6/B3/Gebäudebrand/Weiden am See/Neustift/1/+Polizei\n\n+ DLK/TMB\n\nBrandeinsatz';

describe('extractAlarmLevel', () => {
  it('reads the level from a structured text', () => {
    expect(extractAlarmLevel(B3_SIRENE)).toBe('B3');
    expect(
      extractAlarmLevel('Neusiedl am See/SA1/BMA/Feuerwehrhaus/Neusiedl am See/Satzgasse/9'),
    ).toBe('BMA');
  });

  it('reads the level from a free text', () => {
    expect(extractAlarmLevel('G2 Chlorgas Austritt Martins Therme')).toBe('G2');
  });

  it('returns null without a level', () => {
    expect(
      extractAlarmLevel('Fahrzeugbergung - Outlet Näheres im Feuerwehrhaus'),
    ).toBeNull();
  });
});

describe('locationWords', () => {
  it('drops fire department, route, level, filler words and numbers', () => {
    const words = locationWords(B3_SIRENE);
    expect(words).toContain('weiden');
    expect(words).toContain('neustift');
    expect(words).toContain('gebaeudebrand');
    expect(words).not.toContain('neusiedl');
    expect(words).not.toContain('sirene');
    expect(words).not.toContain('polizei');
    expect(words).not.toContain('b3');
    expect(words).not.toContain('1');
  });
});

describe('isSameIncident', () => {
  it('matches identical texts with a different alarm route', () => {
    expect(
      isSameIncident(alarm('a', B3_SIRENE, 0, WEIDEN), alarm('b', B3_SA6, 1, WEIDEN)),
    ).toBe(true);
  });

  it('matches a manual free-text re-alarm despite far apart coordinates', () => {
    const lsz = alarm(
      'a',
      'Neusiedl am See/SA4/G2/Chlorgasalarm St. Martins Therme/Frauenkirchen/Im Seewinkel/1/Chlorgasaustritt',
      0,
      THERME,
    );
    const manual = alarm('b', 'G2 Chlorgas Austritt Martins Therme', 4, FW_HAUS);
    expect(isSameIncident(lsz, manual)).toBe(true);
  });

  it('matches a different trailing text', () => {
    expect(
      isSameIncident(
        alarm('a', 'Neusiedl am See/SA6/G3/Baustelle Glashaus/Wallern/Huldenweg/13/2700l austritt von Salpetersäure', 0),
        alarm('b', 'Neusiedl am See/SA6/G3/Baustelle Glashaus/Wallern/Huldenweg/13/Nachalarmierung Schadstoffzug', 6),
      ),
    ).toBe(true);
  });

  it('matches an escalation within the same kind', () => {
    expect(
      isSameIncident(
        alarm('a', 'Neusiedl am See/SA1/B2/Zimmerbrand/Jois/Bundesstraße/19', 0),
        alarm('b', 'Neusiedl am See/Sirene/B3/Zimmerbrand/Jois/Bundesstraße/19', 3),
      ),
    ).toBe(true);
    expect(
      isSameIncident(
        alarm('a', 'Neusiedl am See/SA1/BMA/Dehner Gartencenter/Neusiedl am See/Ludwig Boltzmannstraße/16', 0),
        alarm('b', 'Neusiedl am See/Sirene/B2/Geschäftsbrand/Neusiedl am See/Ludwig Boltzmannstraße/16', 5),
      ),
    ).toBe(true);
  });

  it('uses a 15 minute window', () => {
    expect(isSameIncident(alarm('a', B3_SIRENE, 0), alarm('b', B3_SA6, 14))).toBe(true);
    expect(isSameIncident(alarm('a', B3_SIRENE, 0), alarm('b', B3_SA6, 15))).toBe(true);
    expect(isSameIncident(alarm('a', B3_SIRENE, 0), alarm('b', B3_SA6, 16))).toBe(false);
  });

  it('separates two structured alarms more than 1 km apart', () => {
    expect(
      isSameIncident(
        alarm('a', 'Neusiedl am See/SA1/B1/Mistkübelbrand/Seestraße/Neusiedl am See/Seestraße', 0, {
          lat: 47.9405746,
          lon: 16.8453274,
        }),
        alarm('b', 'Neusiedl am See/SA1/B1/Mistkübelbrand/Lidl/Neusiedl am See/Wiener Straße/108', 5, {
          lat: 47.96595,
          lon: 16.83949,
        }),
      ),
    ).toBe(false);
  });

  it('separates different kinds without a shared location word', () => {
    expect(
      isSameIncident(
        alarm('a', 'Neusiedl am See/SA1/B1/Neusiedl am See/Hauptplatz/23/Rauchentwicklung Kachelofen/+Polizei', 0),
        alarm('b', 'Neusiedl am See/SA2/T1/VKU Fahrzeugbergung/Neusiedl am See/Wiener Straße/76', 5),
      ),
    ).toBe(false);
  });

  it('keeps different kinds together when they share a location word', () => {
    expect(
      isSameIncident(
        alarm('a', 'Neusiedl am See/SA1/T1/VKU Fahrzeugbergung/Neusiedl am See/Wiener Straße/76', 0),
        alarm('b', 'Neusiedl am See/SA1/B1/Fahrzeugbrand/Neusiedl am See/Wiener Straße/76', 5),
      ),
    ).toBe(true);
  });
});

describe('findRelatedAlarms', () => {
  it('builds the transitive closure sorted by date without duplicates', () => {
    const a = alarm('a', B3_SIRENE, 0);
    const b = alarm('b', B3_SA6, 12);
    const c = alarm('c', B3_SA6, 24); // 24 min from a, 12 min from b
    const other = alarm('x', B3_SA6, 120);
    expect(findRelatedAlarms(c, [other, c, b, a, b]).map((x) => x.alarmId)).toEqual([
      'a',
      'b',
      'c',
    ]);
  });

  it('does not let a free-text alarm bridge two separate incidents', () => {
    // Unwettertag: zwei T1 an Orten 5 km auseinander, dazwischen eine
    // Nachalarmierung ohne Ortsangabe. Sie gehört zu X, verbindet X aber
    // nicht mit Y.
    const x = alarm(
      'x',
      'Neusiedl am See/SA1/T1/Baum über Straße/Neusiedl am See/Seestraße/1',
      0,
      { lat: 47.95, lon: 16.84 },
    );
    const freeText = alarm('f', 'Nachalarmierung Rettung benötigt', 10);
    const y = alarm(
      'y',
      'Neusiedl am See/SA1/T1/Baum über Straße/Weiden am See/Hauptstraße/1',
      20,
      { lat: 47.93, lon: 16.9 },
    );
    expect(findRelatedAlarms(x, [x, freeText, y]).map((a) => a.alarmId)).toEqual([
      'x',
      'f',
    ]);
  });

  it('never joins two LSZ alarms that contradict each other, even via a free-text primary', () => {
    const x = alarm(
      'x',
      'Neusiedl am See/SA1/T1/Baum über Straße/Neusiedl am See/Seestraße/1',
      0,
      { lat: 47.95, lon: 16.84 },
    );
    const freeText = alarm('f', 'Nachalarmierung Rettung benötigt', 10);
    const y = alarm(
      'y',
      'Neusiedl am See/SA1/T1/Baum über Straße/Weiden am See/Hauptstraße/1',
      20,
      { lat: 47.93, lon: 16.9 },
    );
    const ids = findRelatedAlarms(freeText, [x, freeText, y]).map(
      (a) => a.alarmId,
    );
    expect(ids).toContain('f');
    expect(ids.includes('x') && ids.includes('y')).toBe(false);
  });

  it('always contains the primary alarm', () => {
    const a = alarm('a', B3_SIRENE, 0);
    expect(findRelatedAlarms(a, []).map((x) => x.alarmId)).toEqual(['a']);
  });
});

describe('pickPrimaryAlarm', () => {
  it('prefers the oldest structured alarm', () => {
    const manual = alarm('m', 'G2 Chlorgas Austritt Martins Therme', 0);
    const lsz = alarm('l', 'Neusiedl am See/SA4/G2/Chlorgasalarm/Frauenkirchen/Im Seewinkel/1', 3);
    const later = alarm('z', 'Neusiedl am See/SA4/G2/Chlorgasalarm/Frauenkirchen/Im Seewinkel/1/x', 5);
    expect(pickPrimaryAlarm([manual, later, lsz]).alarmId).toBe('l');
  });

  it('falls back to the oldest alarm', () => {
    const a = alarm('a', 'Fahrzeugbergung Outlet', 0);
    const b = alarm('b', 'Fahrzeugbergung Outlet Nachalarm', 2);
    expect(pickPrimaryAlarm([b, a]).alarmId).toBe('a');
  });
});
