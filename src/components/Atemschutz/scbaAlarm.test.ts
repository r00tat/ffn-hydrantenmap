// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import type { AtemschutzTrupp } from '../../common/atemschutz';
import { berechneStand, vorgabeGeraetesatz } from '../../common/atemschutzUeberwachung';
import { acknowledge, dueScbaAlarms, readAcknowledged } from './scbaAlarm';

const START = '2026-12-30T10:00:00.000Z';
const vorgabe = vorgabeGeraetesatz([]);

function team(over: Partial<AtemschutzTrupp> = {}): AtemschutzTrupp {
  return {
    id: 't1',
    truppKey: 'k1',
    laufendeNummer: 1,
    feuerwehr: 'Musterdorf',
    mitglieder: ['Anna', 'Bernd'],
    status: 'imEinsatz',
    bereitSeit: START,
    abmarschZeit: START,
    druckAbmarsch: 300,
    paTyp: 'standard300',
    flaschenAnzahl: 1,
    flaschenVolumen: 6,
    fuellDruck: 300,
    createdAt: START,
    createdBy: 'u1',
    updatedAt: START,
    updatedBy: 'u1',
    ...over,
  };
}

const retreat = Date.parse(
  berechneStand(team(), new Date(START), { vorgabe })!.rueckzugZeit,
);
const at = (offsetMs: number) => new Date(retreat + offsetMs);

describe('dueScbaAlarms', () => {
  it('reports nothing before the first mark', () => {
    expect(dueScbaAlarms([team()], new Date(START), vorgabe)).toEqual([]);
  });

  it('gives the early warning and the reached retreat different IDs', () => {
    const [early] = dueScbaAlarms([team()], at(-30_000), vorgabe);
    const [due] = dueScbaAlarms([team()], at(5_000), vorgabe);
    expect(early).toMatchObject({ critical: false, warnung: { key: 'rueckzug' } });
    expect(due).toMatchObject({ critical: true, warnung: { key: 'rueckzug' } });
    expect(early.alarmId).not.toBe(due.alarmId);
    // The same alarm keeps its ID, otherwise the acknowledgement would not last.
    expect(dueScbaAlarms([team()], at(65_000), vorgabe)[0].alarmId).toBe(due.alarmId);
  });

  it('puts the team that has to turn back first', () => {
    const later = team({
      id: 't2',
      abmarschZeit: new Date(Date.parse(START) + 10 * 60_000).toISOString(),
    });
    const alarms = dueScbaAlarms([later, team()], at(5_000), vorgabe);
    expect(alarms.map((a) => a.trupp.id)).toEqual(['t1', 't2']);
  });

  it('rests when the team is retreating or was never signed off', () => {
    const retreating = team({
      abfragen: [
        { id: 'a', zeitpunkt: at(-60_000).toISOString(), druck: 100, rueckzug: true },
      ] as unknown as AtemschutzTrupp['abfragen'],
    });
    expect(dueScbaAlarms([retreating], at(5_000), vorgabe)).toEqual([]);
    expect(dueScbaAlarms([team()], at(3 * 60 * 60_000), vorgabe)).toEqual([]);
  });
});

describe('acknowledge', () => {
  beforeEach(() => window.localStorage.clear());

  it('survives a reload and drops old entries', () => {
    const now = Date.now();
    acknowledge({ old: now - 25 * 60 * 60_000 }, 'new', now);
    expect(readAcknowledged()).toEqual({ new: now });
  });

  it('reads broken storage as empty', () => {
    window.localStorage.setItem('asue-alarm-ack', '{');
    expect(readAcknowledged()).toEqual({});
  });
});
