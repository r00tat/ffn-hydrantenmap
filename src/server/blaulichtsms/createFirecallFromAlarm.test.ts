import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('server-only', () => ({}));

const {
  whereMock,
  setMock,
  updateMock,
  docMock,
  scalarRef,
  arrayRef,
  locks,
  firecalls,
} = vi.hoisted(() => ({
  whereMock: vi.fn(),
  setMock: vi.fn(),
  updateMock: vi.fn(),
  docMock: vi.fn(),
  scalarRef: { docs: [] as any[] },
  arrayRef: { docs: [] as any[] },
  // Sperrdokumente je Einsatz (Hauptalarm) und Einsätze für den Lookup über
  // die Sperre, jeweils nach Dokument-ID.
  locks: new Map<string, Record<string, unknown>>(),
  firecalls: new Map<string, Record<string, unknown>>(),
}));

// Chainable query stub: .where().where()... .get()
function makeQuery(result: { docs: any[] }) {
  const q: any = {};
  q.where = vi.fn(() => q);
  q.get = vi.fn(async () => result);
  return q;
}

let newIdCounter = 0;

function docRef(collectionName: string, id?: string) {
  const docId = id ?? `new${++newIdCounter}`;
  const store = collectionName === 'call' ? firecalls : locks;
  return {
    id: docId,
    collectionName,
    get: async () => ({
      id: docId,
      exists: store.has(docId),
      data: () => store.get(docId),
    }),
  };
}

vi.mock('../firebase/admin', () => ({
  firestore: {
    collection: (name: string) => ({
      where: (field: string, ...rest: any[]) => {
        whereMock(field, ...rest);
        return field === 'blaulichtSmsAlarmIds'
          ? makeQuery(arrayRef)
          : makeQuery(scalarRef);
      },
      doc: (id?: string) => {
        if (name === 'call' && id) docMock(id);
        return docRef(name, id);
      },
    }),
    runTransaction: async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        get: (target: { get: () => Promise<unknown> }) => target.get(),
        set: (ref: { id: string; collectionName: string }, data: unknown) =>
          setMock(ref.collectionName, ref.id, data),
        update: (_ref: unknown, data: unknown) => updateMock(data),
      }),
  },
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    arrayUnion: (...values: string[]) => ({ __arrayUnion: values }),
  },
}));

/** Daten des neu angelegten Einsatzes (`set` in die Sammlung `call`). */
function writtenFirecall() {
  const call = setMock.mock.calls.find(([name]) => name === 'call');
  return call?.[2] as Record<string, unknown>;
}

function firecallWrites() {
  return setMock.mock.calls.filter(([name]) => name === 'call');
}

import { createFirecallFromAlarm } from './createFirecallFromAlarm';
import type { BlaulichtSmsAlarm } from '../../common/blaulichtsms';

function makeAlarm(
  alarmId: string,
  alarmText: string,
  alarmDate: string,
  coords: { lat: number; lon: number } | null = null,
): BlaulichtSmsAlarm {
  return {
    alarmId,
    alarmText,
    alarmDate,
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
  } as BlaulichtSmsAlarm;
}

const alarm = makeAlarm('a1', 'a/b/B2/Brand/Ort', '2026-07-22T10:00:00.000Z');

const sirene = makeAlarm(
  'sirene',
  'Neusiedl am See/Sirene/B3/Gebäudebrand/Weiden am See/Neustift/1',
  '2026-12-07T02:40:20.000Z',
  { lat: 47.926, lon: 16.87 },
);
const sa6 = makeAlarm(
  'sa6',
  'Neusiedl am See/SA6/B3/Gebäudebrand/Weiden am See/Neustift/1',
  '2026-12-07T02:41:30.000Z',
);
const unrelated = makeAlarm(
  'other',
  'Neusiedl am See/SA1/T1/Fahrzeugbergung/Neusiedl am See/Wiener Straße/1',
  '2026-12-06T10:00:00.000Z',
);

function fcDoc(id: string, data: Record<string, unknown>) {
  return { id, data: () => data };
}

describe('createFirecallFromAlarm', () => {
  beforeEach(() => {
    whereMock.mockReset();
    setMock.mockReset();
    updateMock.mockReset();
    docMock.mockReset();
    scalarRef.docs = [];
    arrayRef.docs = [];
    locks.clear();
    firecalls.clear();
    newIdCounter = 0;
  });

  it('returns the existing firecall when one is linked to the alarm (idempotent)', async () => {
    scalarRef.docs = [
      fcDoc('existing1', {
        name: 'Alt',
        group: 'ffnd',
        deleted: false,
        blaulichtSmsAlarmIds: ['a1'],
      }),
    ];
    const result = await createFirecallFromAlarm(alarm, 'ffnd', 'owner1');
    expect(result.created).toBe(false);
    expect(result.id).toBe('existing1');
    expect(result.addedAlarmIds).toEqual([]);
    expect(firecallWrites()).toEqual([]);
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('ignores soft-deleted matches and creates a new firecall', async () => {
    scalarRef.docs = [
      fcDoc('deleted1', { name: 'Weg', group: 'ffnd', deleted: true }),
    ];
    const result = await createFirecallFromAlarm(alarm, 'ffnd', 'owner1');
    expect(result.created).toBe(true);
    expect(result.id).toBe('new1');
    expect(firecallWrites()).toHaveLength(1);
    const written = writtenFirecall();
    expect(written).toMatchObject({
      name: 'B2 Brand Ort',
      group: 'ffnd',
      blaulichtSmsAlarmId: 'a1',
      blaulichtSmsAlarmIds: ['a1'],
      user: 'owner1',
      deleted: false,
    });
    expect(typeof written.created).toBe('string');
  });

  it('creates a new firecall when no match exists', async () => {
    const result = await createFirecallFromAlarm(alarm, 'ffnd', 'owner1');
    expect(result).toMatchObject({
      id: 'new1',
      created: true,
      name: 'B2 Brand Ort',
      blaulichtSmsAlarmIds: ['a1'],
      addedAlarmIds: [],
    });
  });

  it('ignores a matching firecall from a different group and creates a new one', async () => {
    scalarRef.docs = [
      fcDoc('otherGroup1', { name: 'Fremd', group: 'other', deleted: false }),
    ];
    const result = await createFirecallFromAlarm(alarm, 'ffnd', 'owner1');
    expect(result.created).toBe(true);
    expect(result.id).toBe('new1');
    expect(firecallWrites()).toHaveLength(1);
  });

  it('creates one firecall with all related alarms', async () => {
    const result = await createFirecallFromAlarm(sa6, 'ffnd', 'owner1', [
      sa6,
      sirene,
      unrelated,
    ]);
    expect(result).toMatchObject({
      id: 'new1',
      created: true,
      blaulichtSmsAlarmId: 'sa6',
      blaulichtSmsAlarmIds: ['sirene', 'sa6'],
    });
    const written = writtenFirecall();
    expect(written).toMatchObject({
      name: 'B3 Gebäudebrand Weiden am See',
      blaulichtSmsAlarmId: 'sirene',
      blaulichtSmsAlarmIds: ['sirene', 'sa6'],
      date: '2026-12-07T02:40:20.000Z',
      lat: 47.926,
      lng: 16.87,
    });
    // Lookup covers every related alarm id.
    expect(whereMock).toHaveBeenCalledWith('blaulichtSmsAlarmId', 'in', [
      'sirene',
      'sa6',
    ]);
    expect(whereMock).toHaveBeenCalledWith(
      'blaulichtSmsAlarmIds',
      'array-contains-any',
      ['sirene', 'sa6'],
    );
  });

  it('takes no coordinates from a free-text alarm when the LSZ alarm has none', async () => {
    const lszNoCoords = makeAlarm(
      'l',
      'Neusiedl am See/SA4/G2/Chlorgasalarm/Frauenkirchen/Im Seewinkel/1',
      '2026-11-04T14:06:00.000Z',
    );
    const manual = makeAlarm(
      'm',
      'G2 Chlorgas Austritt Martins Therme',
      '2026-11-04T14:04:00.000Z',
      { lat: 47.8, lon: 16.9 },
    );
    await createFirecallFromAlarm(lszNoCoords, 'ffnd', 'owner1', [
      lszNoCoords,
      manual,
    ]);
    const written = writtenFirecall();
    expect(written).toMatchObject({
      name: 'G2 Chlorgasalarm Frauenkirchen',
      blaulichtSmsAlarmId: 'l',
      blaulichtSmsAlarmIds: ['m', 'l'],
      date: '2026-11-04T14:04:00.000Z',
    });
    // Ein Freitext-Alarm kann die Position des Verfassers tragen.
    expect(written.lat).toBeUndefined();
    expect(written.lng).toBeUndefined();
  });

  it('appends a new related alarm to the existing firecall instead of creating one', async () => {
    arrayRef.docs = [
      fcDoc('fcSirene', {
        name: 'B3 Gebäudebrand Weiden am See',
        group: 'ffnd',
        deleted: false,
        blaulichtSmsAlarmId: 'sirene',
        blaulichtSmsAlarmIds: ['sirene'],
      }),
    ];
    const result = await createFirecallFromAlarm(sa6, 'ffnd', 'owner1', [
      sa6,
      sirene,
    ]);
    expect(firecallWrites()).toEqual([]);
    expect(docMock).toHaveBeenCalledWith('fcSirene');
    expect(updateMock).toHaveBeenCalledTimes(1);
    const update = updateMock.mock.calls[0][0];
    expect(update.blaulichtSmsAlarmIds).toEqual({ __arrayUnion: ['sa6'] });
    expect(update.updatedBy).toBe('owner1');
    expect(typeof update.updatedAt).toBe('string');
    expect(result).toMatchObject({
      id: 'fcSirene',
      created: false,
      blaulichtSmsAlarmId: 'sa6',
      blaulichtSmsAlarmIds: ['sirene', 'sa6'],
      addedAlarmIds: ['sa6'],
    });
  });

  it('prefers the firecall already linked to the alarm and never links an alarm twice', async () => {
    arrayRef.docs = [
      fcDoc('newer', {
        name: 'N',
        group: 'ffnd',
        deleted: false,
        created: '2026-12-07T02:43:00.000Z',
        blaulichtSmsAlarmIds: ['sa6'],
      }),
      fcDoc('older', {
        name: 'O',
        group: 'ffnd',
        deleted: false,
        created: '2026-12-07T02:41:00.000Z',
        blaulichtSmsAlarmIds: ['sirene'],
      }),
    ];
    const result = await createFirecallFromAlarm(sa6, 'ffnd', 'owner1', [
      sa6,
      sirene,
    ]);
    // sa6 hängt schon an „newer“, sirene an „older“: Nichts wird doppelt
    // verknüpft, der Aufruf bleibt idempotent.
    expect(result.id).toBe('newer');
    expect(result.addedAlarmIds).toEqual([]);
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('picks the oldest firecall when none is linked to the alarm itself', async () => {
    const sa8 = makeAlarm(
      'sa8',
      'Neusiedl am See/SA8/B3/Gebäudebrand/Weiden am See/Neustift/1',
      '2026-12-07T02:42:30.000Z',
    );
    arrayRef.docs = [
      fcDoc('newer', {
        name: 'N',
        group: 'ffnd',
        deleted: false,
        created: '2026-12-07T02:43:00.000Z',
        blaulichtSmsAlarmIds: ['sa6'],
      }),
      fcDoc('older', {
        name: 'O',
        group: 'ffnd',
        deleted: false,
        created: '2026-12-07T02:41:00.000Z',
        blaulichtSmsAlarmIds: ['sirene'],
      }),
    ];
    const result = await createFirecallFromAlarm(sa8, 'ffnd', 'owner1', [
      sa6,
      sirene,
      sa8,
    ]);
    expect(result.id).toBe('older');
    expect(result.addedAlarmIds).toEqual(['sa8']);
  });

  it('keeps the original alarm when a legacy firecall only has the scalar id', async () => {
    scalarRef.docs = [
      fcDoc('legacy', {
        name: 'Alt',
        group: 'ffnd',
        deleted: false,
        blaulichtSmsAlarmId: 'sirene',
      }),
    ];
    const result = await createFirecallFromAlarm(sa6, 'ffnd', 'owner1', [
      sa6,
      sirene,
    ]);
    expect(updateMock.mock.calls[0][0].blaulichtSmsAlarmIds).toEqual({
      __arrayUnion: ['sirene', 'sa6'],
    });
    expect(result.blaulichtSmsAlarmIds).toEqual(['sirene', 'sa6']);
  });

  it('writes a lock per incident together with the new firecall', async () => {
    await createFirecallFromAlarm(sa6, 'ffnd', 'owner1', [sa6, sirene]);
    const lock = setMock.mock.calls.find(
      ([name]) => name === 'blaulichtSmsIncident',
    );
    expect(lock?.[1]).toBe('ffnd_sirene');
    expect(lock?.[2]).toMatchObject({
      firecallId: 'new1',
      group: 'ffnd',
      alarmId: 'sirene',
    });
  });

  it('uses the firecall from the incident lock when a concurrent call created it', async () => {
    // Der Lookup über die Alarm-IDs findet (noch) nichts, die Sperre aber
    // nennt den Einsatz, den der parallele Aufruf gerade angelegt hat.
    locks.set('ffnd_sirene', { firecallId: 'parallel', group: 'ffnd' });
    firecalls.set('parallel', {
      name: 'B3 Gebäudebrand Weiden am See',
      group: 'ffnd',
      deleted: false,
      blaulichtSmsAlarmIds: ['sirene'],
    });
    const result = await createFirecallFromAlarm(sa6, 'ffnd', 'owner1', [
      sa6,
      sirene,
    ]);
    expect(firecallWrites()).toEqual([]);
    expect(result).toMatchObject({
      id: 'parallel',
      created: false,
      addedAlarmIds: ['sa6'],
    });
  });

  it('creates a new firecall when the locked firecall was deleted', async () => {
    locks.set('ffnd_sirene', { firecallId: 'gone', group: 'ffnd' });
    firecalls.set('gone', { name: 'Weg', group: 'ffnd', deleted: true });
    const result = await createFirecallFromAlarm(sa6, 'ffnd', 'owner1', [
      sa6,
      sirene,
    ]);
    expect(result.created).toBe(true);
    expect(firecallWrites()).toHaveLength(1);
  });
});
