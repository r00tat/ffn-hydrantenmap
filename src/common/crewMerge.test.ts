import { describe, expect, it } from 'vitest';
import type { CrewAssignment } from '../components/firebase/firestore';
import {
  collectConfirmedPersons,
  collectHiddenRecipients,
  isHiddenCrewEntry,
  collectUnconfirmedRecipients,
  confirmedCrewAssignments,
  confirmedRecipientsKey,
  CrewRecipient,
  planCrewSync,
  visibleCrewAssignments,
} from './crewMerge';

const alarm = (...recipients: CrewRecipient[]) => ({ recipients });
const yes = (id: string, name: string): CrewRecipient => ({
  id,
  name,
  participation: 'yes',
});
const no = (id: string, name: string): CrewRecipient => ({
  id,
  name,
  participation: 'no',
});

const crew = (
  id: string,
  recipientId: string,
  name: string,
  extra: Partial<CrewAssignment> = {},
): CrewAssignment => ({
  id,
  recipientId,
  name,
  vehicleId: null,
  vehicleName: '',
  funktion: 'Feuerwehrmann',
  source: 'alarm',
  ...extra,
});

describe('collectConfirmedPersons', () => {
  it('führt dieselbe Person aus zwei Alarmen unter verschiedenen IDs zusammen', () => {
    const persons = collectConfirmedPersons([
      alarm(yes('a1-max', 'Mustermann Max')),
      alarm(yes('a2-max', 'Mustermann Max'), yes('a2-eva', 'Muster Eva')),
    ]);
    expect(persons).toHaveLength(2);
    expect(persons[0]).toMatchObject({
      id: 'a1-max',
      name: 'Mustermann Max',
      ids: ['a1-max', 'a2-max'],
    });
    expect(persons[1]).toMatchObject({ id: 'a2-eva', ids: ['a2-eva'] });
  });

  it('erkennt die Person auch bei gedrehtem Namen', () => {
    const persons = collectConfirmedPersons([
      alarm(yes('a1', 'Mustermann Max')),
      alarm(yes('a2', 'Max Mustermann')),
    ]);
    expect(persons).toHaveLength(1);
  });

  it('hält gleichnamige Empfänger desselben Alarms getrennt', () => {
    const persons = collectConfirmedPersons([
      alarm(yes('x1', 'Muster Hans'), yes('x2', 'Muster Hans')),
      alarm(yes('y1', 'Muster Hans'), yes('y2', 'Muster Hans')),
    ]);
    expect(persons).toHaveLength(2);
    expect(persons.map((p) => p.ids)).toEqual([
      ['x1', 'y1'],
      ['x2', 'y2'],
    ]);
  });
});

const fn = (shortForm: string, order: number, bg = '#cc0000', fg = '#ffffff') => ({
  functionId: `f-${shortForm}`,
  name: `Qualifikation ${shortForm}`,
  order,
  shortForm,
  backgroundHexColorCode: bg,
  foregroundHexColorCode: fg,
});
const yesWith = (id: string, name: string, functions: ReturnType<typeof fn>[]) => ({
  ...yes(id, name),
  functions,
});
const qual = (shortForm: string, order: number, bg = '#cc0000', fg = '#ffffff') => ({
  id: `f-${shortForm}`,
  shortForm,
  name: `Qualifikation ${shortForm}`,
  order,
  backgroundColor: bg,
  color: fg,
});

describe('Qualifikationen aus BlaulichtSMS', () => {
  it('sammelt die Qualifikationen einer Person über alle Alarme, nach Reihenfolge', () => {
    const [person] = collectConfirmedPersons([
      alarm(yesWith('a1-max', 'Mustermann Max', [fn('TLF', 3), fn('BOT', 1)])),
      alarm(yesWith('a2-max', 'Mustermann Max', [fn('RLF', 2), fn('BOT', 1)])),
    ]);
    expect(person.qualifications).toEqual([qual('BOT', 1), qual('RLF', 2), qual('TLF', 3)]);
  });

  it('kommt ohne Qualifikationen mit einer leeren Liste aus', () => {
    const [person] = collectConfirmedPersons([alarm(yes('a1', 'Beispiel Otto'))]);
    expect(person.qualifications).toEqual([]);
  });

  it('frischt geänderte Qualifikationen am bestehenden Eintrag auf', () => {
    const persons = collectConfirmedPersons([
      alarm(yesWith('r1', 'Beispiel Ida', [fn('BOT', 1)])),
    ]);
    const plan = planCrewSync(
      [{ id: 'd1', data: crew('d1', 'r1', 'Beispiel Ida', { vehicleId: 'v1' }) }],
      persons,
    );
    expect(plan.updates).toEqual([
      { id: 'd1', changes: { qualifications: [qual('BOT', 1)] } },
    ]);
  });

  it('schreibt nichts, wenn die Qualifikationen schon stimmen', () => {
    const persons = collectConfirmedPersons([
      alarm(yesWith('r1', 'Beispiel Ida', [fn('BOT', 1)])),
    ]);
    const plan = planCrewSync(
      [
        {
          id: 'd1',
          data: crew('d1', 'r1', 'Beispiel Ida', { qualifications: [qual('BOT', 1)] }),
        },
      ],
      persons,
    );
    expect(plan.updates).toEqual([]);
  });

  it('nimmt beim Zusammenführen von Duplikaten die Qualifikationen mit', () => {
    const persons = collectConfirmedPersons([
      alarm(yesWith('a1', 'Beispiel Ida', [fn('BOT', 1)])),
      alarm(yesWith('a2', 'Beispiel Ida', [fn('BOT', 1)])),
    ]);
    const plan = planCrewSync(
      [
        { id: 'd1', data: crew('d1', 'a1', 'Beispiel Ida') },
        { id: 'd2', data: crew('d2', 'a2', 'Beispiel Ida', { vehicleId: 'v1' }) },
      ],
      persons,
    );
    expect(plan.deleteIds).toEqual(['d1']);
    expect(plan.updates).toEqual([
      { id: 'd2', changes: { qualifications: [qual('BOT', 1)] } },
    ]);
  });
});

describe('planCrewSync', () => {
  const persons = collectConfirmedPersons([
    alarm(yes('a1-max', 'Mustermann Max'), yes('a1-eva', 'Muster Eva')),
    alarm(yes('a2-max', 'Mustermann Max'), yes('a2-eva', 'Muster Eva')),
  ]);

  it('legt eine Person aus zwei Alarmen nur einmal an', () => {
    const plan = planCrewSync([], persons);
    expect(plan.create.map((p) => p.id)).toEqual(['a1-max', 'a1-eva']);
  });

  it('legt nichts an, wenn die Person unter der ID des anderen Alarms schon steht', () => {
    const plan = planCrewSync(
      [
        { id: 'd1', data: crew('d1', 'a2-max', 'Mustermann Max') },
        { id: 'd2', data: crew('d2', 'a2-eva', 'Muster Eva') },
      ],
      persons,
    );
    expect(plan).toEqual({ deleteIds: [], updates: [], create: [] });
  });

  it('löst ein bestehendes Duplikat auf und behält den bearbeiteten Eintrag', () => {
    const plan = planCrewSync(
      [
        { id: 'd1', data: crew('d1', 'a1-max', 'Mustermann Max') },
        {
          id: 'd2',
          data: crew('d2', 'a2-max', 'Mustermann Max', {
            vehicleId: 'v1',
            vehicleName: 'TLFA',
            funktion: 'Maschinist',
          }),
        },
        {
          id: 'd3',
          data: crew('d3', 'a1-eva', 'Muster Eva', {
            funktion: 'Atemschutzträger',
          }),
        },
        { id: 'd4', data: crew('d4', 'a2-eva', 'Muster Eva') },
      ],
      persons,
    );
    expect(plan.deleteIds.sort()).toEqual(['d1', 'd4']);
    expect(plan.updates).toEqual([]);
    expect(plan.create).toEqual([]);
  });

  it('übernimmt Fahrzeug und Funktion verteilter Duplikate auf den behaltenen Eintrag', () => {
    const plan = planCrewSync(
      [
        {
          id: 'd1',
          data: crew('d1', 'a1-max', 'Mustermann Max', {
            funktion: 'Gruppenkommandant',
          }),
        },
        {
          id: 'd2',
          data: crew('d2', 'a2-max', 'Mustermann Max', {
            vehicleId: 'v1',
            vehicleName: 'TLFA',
          }),
        },
      ],
      persons,
    );
    expect(plan.deleteIds).toEqual(['d1']);
    expect(plan.updates).toEqual([
      { id: 'd2', changes: { funktion: 'Gruppenkommandant' } },
    ]);
  });

  it('räumt weiterhin Duplikate mit gleicher ID auf', () => {
    const plan = planCrewSync(
      [
        { id: 'd1', data: crew('d1', 'old', 'Beispiel Otto') },
        {
          id: 'd2',
          data: crew('d2', 'old', 'Beispiel Otto', { vehicleId: 'v2' }),
        },
      ],
      persons,
    );
    expect(plan.deleteIds).toEqual(['d1']);
  });

  it('findet einen von Hand angelegten Eintrag über den Namen wieder', () => {
    const plan = planCrewSync(
      [
        {
          id: 'd1',
          data: crew('d1', 'manual-1', 'Max Mustermann', { source: 'manual' }),
        },
      ],
      persons,
    );
    expect(plan.create.map((p) => p.id)).toEqual(['a1-eva']);
  });
});

describe('visibleCrewAssignments', () => {
  const alarms = [
    alarm(yes('a1-max', 'Mustermann Max'), no('a1-eva', 'Muster Eva')),
    alarm(yes('a2-max', 'Mustermann Max'), yes('a2-eva', 'Muster Eva')),
  ];

  it('zeigt einen Eintrag, dessen ID nur im anderen Alarm zugesagt hat', () => {
    const visible = visibleCrewAssignments(
      [crew('d1', 'a1-eva', 'Muster Eva', { vehicleId: 'v1' })],
      alarms,
    );
    expect(visible.map((a) => a.id)).toEqual(['d1']);
  });

  it('zeigt eine Person nur einmal, und zwar den bearbeiteten Eintrag', () => {
    const visible = visibleCrewAssignments(
      [
        crew('d1', 'a1-max', 'Mustermann Max'),
        crew('d2', 'a2-max', 'Mustermann Max', { vehicleId: 'v1' }),
      ],
      alarms,
    );
    expect(visible.map((a) => a.id)).toEqual(['d2']);
  });

  it('blendet einen Alarm-Eintrag ohne Zusage aus, von Hand angelegte nicht', () => {
    const visible = visibleCrewAssignments(
      [
        crew('d1', 'gone', 'Beispiel Otto'),
        crew('d2', 'manual-1', 'Beispiel Ida', { source: 'manual' }),
      ],
      alarms,
    );
    expect(visible.map((a) => a.id)).toEqual(['d2']);
  });

  it('zeigt ohne Alarme alle Einträge, je ID einmal', () => {
    const visible = visibleCrewAssignments(
      [
        crew('d1', 'r1', 'Beispiel Otto'),
        crew('d2', 'r1', 'Beispiel Otto'),
        crew('d3', 'r2', 'Beispiel Ida'),
      ],
      null,
    );
    expect(visible.map((a) => a.id)).toEqual(['d1', 'd3']);
  });
});

describe('confirmedCrewAssignments', () => {
  const alarms = [
    alarm(yes('a1-max', 'Mustermann Max'), no('a1-eva', 'Muster Eva')),
    alarm(yes('a2-ida', 'Beispiel Ida')),
  ];

  it('zeigt nur Personen mit Zusage, auch von Hand angelegte nicht', () => {
    const result = confirmedCrewAssignments(
      [
        crew('d1', 'a1-max', 'Mustermann Max'),
        crew('d2', 'a1-eva', 'Muster Eva'),
        crew('d3', 'manual-1', 'Beispiel Otto', { source: 'manual' }),
      ],
      alarms,
    );
    expect(result.map((a) => a.id)).toEqual(['d1']);
  });

  it('behält einen von Hand angelegten Eintrag einer Person, die zugesagt hat', () => {
    const result = confirmedCrewAssignments(
      [crew('d1', 'manual-1', 'Beispiel Ida', { source: 'manual', vehicleId: 'v1' })],
      alarms,
    );
    expect(result.map((a) => a.id)).toEqual(['d1']);
  });

  // BlaulichtSMS liefert nur aktuelle Alarme. Ist der Alarm abgelaufen (oder
  // noch nicht geladen), tragen die gespeicherten Übernahmen aus dem Alarm.
  it('nimmt ohne geladene Alarme die gespeicherten Zusagen, nicht die von Hand', () => {
    const stored = [
      crew('d1', 'r1', 'Beispiel Otto'),
      crew('d2', 'r1', 'Beispiel Otto', { vehicleId: 'v1' }),
      crew('d3', 'r2', 'Beispiel Ida', { source: undefined }),
      crew('d4', 'manual-1', 'Beispiel Dora', { source: 'manual' }),
    ];
    expect(confirmedCrewAssignments(stored, []).map((a) => a.id)).toEqual([
      'd2',
      'd3',
    ]);
    expect(confirmedCrewAssignments(stored, undefined).map((a) => a.id)).toEqual([
      'd2',
      'd3',
    ]);
  });
});

describe('confirmedRecipientsKey', () => {
  it('ändert sich mit einer neuen Zusage, nicht mit einer Absage', () => {
    const before = confirmedRecipientsKey([alarm(yes('r1', 'A'), no('r2', 'B'))]);
    expect(confirmedRecipientsKey([alarm(yes('r1', 'A'), no('r2', 'B'), no('r3', 'C'))])).toBe(before);
    expect(confirmedRecipientsKey([alarm(yes('r1', 'A'), yes('r2', 'B'))])).not.toBe(before);
  });

  it('hängt nicht von der Reihenfolge ab und ist ohne Alarme leer', () => {
    expect(confirmedRecipientsKey([alarm(yes('r2', 'B'), yes('r1', 'A'))])).toBe(
      confirmedRecipientsKey([alarm(yes('r1', 'A'), yes('r2', 'B'))]),
    );
    expect(confirmedRecipientsKey(undefined)).toBe('');
  });
});

describe('collectUnconfirmedRecipients', () => {
  it('bietet niemanden an, der in einem anderen Alarm zugesagt hat', () => {
    const result = collectUnconfirmedRecipients(
      [
        alarm(no('a1-max', 'Mustermann Max'), no('a1-ida', 'Beispiel Ida')),
        alarm(yes('a2-max', 'Mustermann Max'), no('a2-ida', 'Beispiel Ida')),
      ],
      [],
    );
    expect(result).toEqual([
      { id: 'a1-ida', name: 'Beispiel Ida', participation: 'no' },
    ]);
  });

  it('bietet niemanden an, der unter anderer ID schon in der Besatzung steht', () => {
    const result = collectUnconfirmedRecipients(
      [alarm(no('a2-ida', 'Beispiel Ida'))],
      [crew('d1', 'a1-ida', 'Ida Beispiel', { source: 'manual' })],
    );
    expect(result).toEqual([]);
  });
});

describe('ausgeblendete Empfänger (Tablets)', () => {
  const tablet = (id: string): CrewRecipient => ({
    ...yes(id, 'Tablet TLFA'),
    hidden: true,
  });
  const alarms = [
    alarm(yes('a1-max', 'Mustermann Max'), tablet('a1-tab')),
    alarm(tablet('a2-tab'), { ...no('a2-tab2', 'Tablet KDTFA'), hidden: true }),
  ];

  it('zählt sie weder als Zusage noch als weitere Person', () => {
    expect(collectConfirmedPersons(alarms).map((p) => p.name)).toEqual(['Mustermann Max']);
    expect(collectUnconfirmedRecipients(alarms, [])).toEqual([]);
    expect(confirmedRecipientsKey(alarms)).toBe('a1-max');
  });

  it('löscht beim Abgleich übernommene Einträge, von Hand angelegte bleiben', () => {
    const plan = planCrewSync(
      [
        { id: 'd1', data: crew('d1', 'a1-max', 'Mustermann Max') },
        { id: 'd2', data: crew('d2', 'a1-tab', 'Tablet TLFA', { vehicleId: 'v1' }) },
        { id: 'd3', data: crew('d3', 'alt-id', 'Tablet TLFA') },
        { id: 'd4', data: crew('d4', 'manual-1', 'Tablet TLFA', { source: 'manual' }) },
      ],
      collectConfirmedPersons(alarms),
      collectHiddenRecipients(alarms),
    );
    expect(plan.deleteIds).toEqual(['d2', 'd3']);
    expect(plan.create).toEqual([]);
  });

  it('erkennt Tablets auch ohne geladenen Alarm an der Namensliste', () => {
    const hidden = collectHiddenRecipients(null, ['rlfa tablet']);
    expect(isHiddenCrewEntry(crew('d1', 'x', 'RLFA Tablet'), hidden)).toBe(true);
    expect(
      isHiddenCrewEntry(crew('d2', 'manual-1', 'RLFA Tablet', { source: 'manual' }), hidden),
    ).toBe(false);
    expect(isHiddenCrewEntry(crew('d3', 'y', 'Mustermann Max'), hidden)).toBe(false);
    const plan = planCrewSync([{ id: 'd1', data: crew('d1', 'x', 'RLFA Tablet') }], [], hidden);
    expect(plan.deleteIds).toEqual(['d1']);
  });

  it('zeigt übernommene Einträge der Tablets nicht mehr an', () => {
    const entries = [
      crew('d1', 'a1-max', 'Mustermann Max'),
      crew('d2', 'a1-tab', 'Tablet TLFA'),
    ];
    expect(visibleCrewAssignments(entries, alarms).map((a) => a.id)).toEqual(['d1']);
    expect(confirmedCrewAssignments(entries, alarms).map((a) => a.id)).toEqual(['d1']);
  });
});

describe('response message and estimated arrival', () => {
  const ARRIVAL = '2026-12-18T14:47:14.101Z';
  const reply = (
    id: string,
    participationMessage: string | null,
    estimatedArrival: string | null = null,
  ): CrewRecipient => ({ ...yes(id, 'Mustermann Max'), participationMessage, estimatedArrival });

  it('takes both over from the recipient, trimmed', () => {
    const [person] = collectConfirmedPersons([alarm(reply('r1', ' Test Nachricht ', ARRIVAL))]);
    expect(person).toMatchObject({
      participationMessage: 'Test Nachricht',
      estimatedArrival: ARRIVAL,
    });
  });

  it('treats blank messages and unreadable times as missing', () => {
    const [person] = collectConfirmedPersons([alarm(reply('r1', '  ', 'soon'))]);
    expect(person).toMatchObject({ participationMessage: null, estimatedArrival: null });
  });

  it('uses the newest alarm with a response, independent of the order', () => {
    const older = { alarmDate: '2026-12-18T14:00:00Z', recipients: [reply('a1', 'alt', ARRIVAL)] };
    const newer = { alarmDate: '2026-12-18T14:10:00Z', recipients: [reply('a2', 'neu')] };
    const silent = { alarmDate: '2026-12-18T14:20:00Z', recipients: [reply('a3', null)] };
    for (const alarms of [
      [older, newer, silent],
      [silent, newer, older],
    ]) {
      // As a pair: the arrival of the older response no longer applies.
      expect(collectConfirmedPersons(alarms)[0]).toMatchObject({
        participationMessage: 'neu',
        estimatedArrival: null,
      });
    }
  });

  it('updates the entry when the response changes, and clears a withdrawn one', () => {
    const sync = (entry: Partial<CrewAssignment>, recipient: CrewRecipient) =>
      planCrewSync(
        [{ id: 'd1', data: crew('d1', 'r1', 'Mustermann Max', { qualifications: [], ...entry }) }],
        collectConfirmedPersons([alarm(recipient)]),
      ).updates;
    expect(sync({}, reply('r1', 'Hallo', ARRIVAL))).toEqual([
      { id: 'd1', changes: { participationMessage: 'Hallo', estimatedArrival: ARRIVAL } },
    ]);
    expect(
      sync({ participationMessage: 'Hallo', estimatedArrival: ARRIVAL }, reply('r1', null)),
    ).toEqual([{ id: 'd1', changes: { participationMessage: null, estimatedArrival: null } }]);
    expect(sync({ participationMessage: 'Hallo' }, reply('r1', 'Hallo'))).toEqual([]);
    expect(sync({}, reply('r1', null))).toEqual([]);
  });

  it('keeps the stored response once the alarm is no longer delivered', () => {
    const entry = crew('d1', 'r1', 'Mustermann Max', { participationMessage: 'Hallo' });
    expect(planCrewSync([{ id: 'd1', data: entry }], []).updates).toEqual([]);
  });

  it('changes the sync key when a message or arrival comes in later', () => {
    const before = confirmedRecipientsKey([alarm(reply('r1', null))]);
    expect(confirmedRecipientsKey([alarm(reply('r1', 'Hallo'))])).not.toBe(before);
    expect(confirmedRecipientsKey([alarm(reply('r1', null, ARRIVAL))])).not.toBe(before);
  });
});
