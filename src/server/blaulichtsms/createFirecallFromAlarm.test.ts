import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('server-only', () => ({}));

const { whereMock, addMock, updateMock, docMock, scalarRef, arrayRef } =
  vi.hoisted(() => ({
    whereMock: vi.fn(),
    addMock: vi.fn(),
    updateMock: vi.fn(),
    docMock: vi.fn(),
    scalarRef: { docs: [] as any[] },
    arrayRef: { docs: [] as any[] },
  }));

// Chainable query stub: .where().where()... .get()
function makeQuery(result: { docs: any[] }) {
  const q: any = {};
  q.where = vi.fn(() => q);
  q.get = vi.fn(async () => result);
  return q;
}

vi.mock('../firebase/admin', () => ({
  firestore: {
    collection: () => ({
      where: (field: string, ...rest: any[]) => {
        whereMock(field, ...rest);
        return field === 'blaulichtSmsAlarmIds'
          ? makeQuery(arrayRef)
          : makeQuery(scalarRef);
      },
      add: addMock,
      doc: (id: string) => {
        docMock(id);
        return { update: updateMock };
      },
    }),
  },
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    arrayUnion: (...values: string[]) => ({ __arrayUnion: values }),
  },
}));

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
    addMock.mockReset();
    updateMock.mockReset().mockResolvedValue(undefined);
    docMock.mockReset();
    scalarRef.docs = [];
    arrayRef.docs = [];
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
    expect(addMock).not.toHaveBeenCalled();
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('ignores soft-deleted matches and creates a new firecall', async () => {
    scalarRef.docs = [
      fcDoc('deleted1', { name: 'Weg', group: 'ffnd', deleted: true }),
    ];
    addMock.mockResolvedValue({ id: 'new1' });
    const result = await createFirecallFromAlarm(alarm, 'ffnd', 'owner1');
    expect(result.created).toBe(true);
    expect(result.id).toBe('new1');
    expect(addMock).toHaveBeenCalledTimes(1);
    const written = addMock.mock.calls[0][0];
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
    addMock.mockResolvedValue({ id: 'new2' });
    const result = await createFirecallFromAlarm(alarm, 'ffnd', 'owner1');
    expect(result).toMatchObject({
      id: 'new2',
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
    addMock.mockResolvedValue({ id: 'new3' });
    const result = await createFirecallFromAlarm(alarm, 'ffnd', 'owner1');
    expect(result.created).toBe(true);
    expect(result.id).toBe('new3');
    expect(addMock).toHaveBeenCalledTimes(1);
  });

  it('creates one firecall with all related alarms', async () => {
    addMock.mockResolvedValue({ id: 'new4' });
    const result = await createFirecallFromAlarm(sa6, 'ffnd', 'owner1', [
      sa6,
      sirene,
      unrelated,
    ]);
    expect(result).toMatchObject({
      id: 'new4',
      created: true,
      blaulichtSmsAlarmId: 'sa6',
      blaulichtSmsAlarmIds: ['sirene', 'sa6'],
    });
    const written = addMock.mock.calls[0][0];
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

  it('takes coordinates from another related alarm when the primary has none', async () => {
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
    addMock.mockResolvedValue({ id: 'new5' });
    await createFirecallFromAlarm(lszNoCoords, 'ffnd', 'owner1', [
      lszNoCoords,
      manual,
    ]);
    const written = addMock.mock.calls[0][0];
    expect(written).toMatchObject({
      name: 'G2 Chlorgasalarm Frauenkirchen',
      blaulichtSmsAlarmId: 'l',
      blaulichtSmsAlarmIds: ['m', 'l'],
      date: '2026-11-04T14:04:00.000Z',
      lat: 47.8,
      lng: 16.9,
    });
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
    expect(addMock).not.toHaveBeenCalled();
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

  it('picks the oldest firecall when several are linked', async () => {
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
    expect(result.id).toBe('older');
    expect(result.addedAlarmIds).toEqual(['sa6']);
  });
});
