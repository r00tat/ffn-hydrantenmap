import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { state } = vi.hoisted(() => ({
  state: {
    docs: [] as { id: string; data: Record<string, unknown> }[],
    writes: [] as [string, string, Record<string, unknown>?][],
    nextId: 0,
  },
}));

vi.mock('../firebase/admin', () => {
  const ref = (id: string) => ({ id });
  const crew = {
    doc: (id?: string) => ref(id ?? `new${++state.nextId}`),
  };
  return {
    firestore: {
      collection: () => ({ doc: () => ({ collection: () => crew }) }),
      runTransaction: async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          get: async () => ({
            docs: state.docs.map((d) => ({ id: d.id, data: () => d.data })),
          }),
          create: (r: { id: string }, data: Record<string, unknown>) =>
            state.writes.push(['create', r.id, data]),
          update: (r: { id: string }, data: Record<string, unknown>) =>
            state.writes.push(['update', r.id, data]),
          delete: (r: { id: string }) => state.writes.push(['delete', r.id]),
        }),
    },
  };
});

import { syncCrewFromAlarms } from './syncCrewFromAlarms';

const yes = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  id,
  name,
  participation: 'yes' as const,
  ...extra,
});

beforeEach(() => {
  state.docs = [];
  state.writes = [];
  state.nextId = 0;
});

describe('syncCrewFromAlarms', () => {
  it('legt neue Zusagen an und schreibt nichts, wenn alles stimmt', async () => {
    const alarms = [{ recipients: [yes('r1', 'Mustermann Max')] }];
    expect(await syncCrewFromAlarms('fc1', alarms, 'monitor')).toBe(1);
    expect(state.writes).toEqual([
      [
        'create',
        'new1',
        expect.objectContaining({
          recipientId: 'r1',
          name: 'Mustermann Max',
          vehicleId: null,
          funktion: 'Feuerwehrmann',
          source: 'alarm',
          updatedBy: 'monitor',
        }),
      ],
    ]);

    state.writes = [];
    state.docs = [
      {
        id: 'd1',
        data: { recipientId: 'r1', name: 'Mustermann Max', source: 'alarm', qualifications: [] },
      },
    ];
    expect(await syncCrewFromAlarms('fc1', alarms, 'monitor')).toBe(0);
    expect(state.writes).toEqual([]);
  });

  it('löscht übernommene Einträge ausgeblendeter Empfänger', async () => {
    state.docs = [
      { id: 'd1', data: { recipientId: 'r2', name: 'Tablet TLFA', source: 'alarm' } },
    ];
    const alarms = [{ recipients: [yes('r2', 'Tablet TLFA', { hidden: true })] }];
    expect(await syncCrewFromAlarms('fc1', alarms, 'monitor')).toBe(1);
    expect(state.writes).toEqual([['delete', 'd1']]);
  });

  it('löscht Tablets der Namensliste auch ohne Alarm', async () => {
    state.docs = [
      { id: 'd1', data: { recipientId: 'r2', name: 'RLFA Tablet', source: 'alarm' } },
      { id: 'd2', data: { recipientId: 'r3', name: 'Mustermann Max', source: 'alarm' } },
    ];
    expect(await syncCrewFromAlarms('fc1', [], 'monitor', ['RLFA Tablet'])).toBe(1);
    expect(state.writes).toEqual([['delete', 'd1']]);
  });
});
