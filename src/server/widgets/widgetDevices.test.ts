import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { state } = vi.hoisted(() => ({
  state: {
    users: {} as Record<string, Record<string, unknown>>,
    devices: [] as { id: string; data: Record<string, unknown> }[],
    wheres: [] as [string, string, unknown][],
    deleted: [] as string[],
    updated: [] as [string, Record<string, unknown>][],
    stored: {} as Record<string, Record<string, unknown> | undefined>,
  },
}));

vi.mock('../firebase/admin', () => {
  const query = () => {
    const q = {
      where: (field: string, op: string, value: unknown) => {
        state.wheres.push([field, op, value]);
        return q;
      },
      get: async () => ({
        docs: state.devices.map((d) => ({ id: d.id, data: () => d.data })),
      }),
    };
    return q;
  };
  return {
    firestore: {
      runTransaction: async <T,>(
        fn: (tx: {
          get: (ref: { path: string }) => Promise<unknown>;
          delete: (ref: { path: string }) => void;
          update: (ref: { path: string }, data: Record<string, unknown>) => void;
        }) => Promise<T>,
      ) =>
        fn({
          get: async (ref) => {
            const id = ref.path.split('/')[1];
            const data = state.stored[id];
            return { exists: data !== undefined, data: () => data };
          },
          delete: (ref) => {
            state.deleted.push(ref.path);
          },
          update: (ref, data) => {
            state.updated.push([ref.path, data]);
          },
        }),
      collection: (name: string) => ({
        ...query(),
        doc: (id: string) => ({
          path: `${name}/${id}`,
          get: async () => ({ data: () => state.users[id] }),
          delete: async () => {
            state.deleted.push(`${name}/${id}`);
          },
        }),
      }),
    },
  };
});

import {
  deleteDeviceIf,
  devicesFor,
  devicesForGroup,
  revokeDeviceWidget,
  widgetAccessFor,
} from './widgetDevices';

const firecall = { id: 'call1', group: 'ffnd' };

beforeEach(() => {
  state.users = {};
  state.devices = [];
  state.wheres = [];
  state.deleted = [];
  state.updated = [];
  state.stored = {};
});

describe('widgetAccessFor', () => {
  it('erlaubt Gruppenmitgliedern Lesen und Schreiben', async () => {
    state.users.u1 = { authorized: true, groupRoles: { ffnd: ['mitglied'] } };
    expect(await widgetAccessFor('u1', firecall)).toEqual({ allowed: true, canWrite: true });
  });

  it('erlaubt einem Gast des Einsatzes nur Lesen, wenn firecallWrite false ist', async () => {
    state.users.u1 = {
      authorized: true,
      firecall: 'call1',
      firecallWrite: false,
      firecallExpiresAt: Date.now() + 60_000,
    };
    expect(await widgetAccessFor('u1', firecall)).toEqual({ allowed: true, canWrite: false });
  });

  it('lehnt einen Gast mit abgelaufenem Zugang ab', async () => {
    state.users.u1 = {
      authorized: true,
      firecall: 'call1',
      firecallWrite: true,
      firecallExpiresAt: Date.now() - 1000,
    };
    expect((await widgetAccessFor('u1', firecall)).allowed).toBe(false);
  });

  it('lehnt eine fremde Gruppe ab', async () => {
    state.users.u1 = { authorized: true, groupRoles: { andere: ['mitglied'] } };
    expect((await widgetAccessFor('u1', firecall)).allowed).toBe(false);
  });

  it('lehnt nicht autorisierte und unbekannte Benutzer ab', async () => {
    state.users.u1 = { authorized: false, groupRoles: { ffnd: ['mitglied'] } };
    expect((await widgetAccessFor('u1', firecall)).allowed).toBe(false);
    expect((await widgetAccessFor('unbekannt', firecall)).allowed).toBe(false);
  });
});

describe('devicesFor', () => {
  it('filtert nach Einsatz und Widget-Typ und setzt die Installations-ID', async () => {
    state.devices = [{ id: 'inst1', data: { uid: 'u1', token: 't1' } }];
    const devices = await devicesFor('call1', 'atemschutz');
    expect(state.wheres).toEqual([
      ['firecallId', '==', 'call1'],
      ['widgets', 'array-contains', 'atemschutz'],
    ]);
    expect(devices).toEqual([{ uid: 'u1', token: 't1', installationId: 'inst1' }]);
  });
});

describe('deleteDeviceIf', () => {
  it('löscht, wenn die gespeicherte Registrierung noch passt', async () => {
    state.stored.inst1 = { uid: 'u1', token: 't1', firecallId: 'call1' };
    const deleted = await deleteDeviceIf('inst1', (d) => d.token === 't1');
    expect(deleted).toBe(true);
    expect(state.deleted).toEqual(['widgetDevice/inst1']);
  });

  it('lässt eine inzwischen erneuerte Registrierung stehen', async () => {
    state.stored.inst1 = { uid: 'u1', token: 't2', firecallId: 'call1' };
    const deleted = await deleteDeviceIf('inst1', (d) => d.token === 't1');
    expect(deleted).toBe(false);
    expect(state.deleted).toEqual([]);
  });

  it('tut ohne Registrierung nichts', async () => {
    const predicate = vi.fn(() => true);
    expect(await deleteDeviceIf('inst1', predicate)).toBe(false);
    expect(predicate).not.toHaveBeenCalled();
    expect(state.deleted).toEqual([]);
  });
});

describe('devicesForGroup', () => {
  it('fragt nach der Gruppe und filtert den Widget-Typ im Code', async () => {
    state.devices = [
      { id: 'inst1', data: { uid: 'u1', widgets: ['zusagen'], groups: ['ffnd'] } },
      { id: 'inst2', data: { uid: 'u2', widgets: ['atemschutz'], groups: ['ffnd'] } },
      { id: 'inst3', data: { uid: 'u3', widgets: ['atemschutz', 'zusagen'], groups: ['ffnd'] } },
    ];
    const devices = await devicesForGroup('ffnd', 'zusagen');
    expect(state.wheres).toEqual([['groups', 'array-contains', 'ffnd']]);
    expect(devices.map((d) => d.installationId)).toEqual(['inst1', 'inst3']);
  });
});

describe('revokeDeviceWidget', () => {
  it('entfernt beim Zusagen-Widget nur die Gruppe, solange weitere bleiben', async () => {
    state.stored.inst1 = { uid: 'u1', widgets: ['zusagen'], groups: ['ffnd', 'andere'] };
    expect(await revokeDeviceWidget('inst1', 'u1', 'zusagen', { firecallId: 'c', groupId: 'ffnd' })).toBe(true);
    expect(state.updated).toEqual([['widgetDevice/inst1', { groups: ['andere'] }]]);
    expect(state.deleted).toEqual([]);
  });

  it('behält das Atemschutz-Widget, wenn das Zusagen-Widget wegfällt', async () => {
    state.stored.inst1 = {
      uid: 'u1',
      firecallId: 'call1',
      widgets: ['atemschutz', 'zusagen'],
      groups: ['ffnd'],
    };
    await revokeDeviceWidget('inst1', 'u1', 'zusagen', { firecallId: 'c', groupId: 'ffnd' });
    expect(state.updated).toEqual([['widgetDevice/inst1', { widgets: ['atemschutz'], groups: [] }]]);
  });

  it('behält das Zusagen-Widget, wenn das Atemschutz-Widget wegfällt', async () => {
    state.stored.inst1 = { uid: 'u1', firecallId: 'call1', widgets: ['atemschutz', 'zusagen'] };
    await revokeDeviceWidget('inst1', 'u1', 'atemschutz', { firecallId: 'call1' });
    expect(state.updated).toEqual([['widgetDevice/inst1', { widgets: ['zusagen'], firecallId: '' }]]);
  });

  it('löscht die Registrierung, wenn kein Widget übrig bleibt', async () => {
    state.stored.inst1 = { uid: 'u1', firecallId: 'call1', widgets: ['atemschutz'] };
    await revokeDeviceWidget('inst1', 'u1', 'atemschutz', { firecallId: 'call1' });
    expect(state.deleted).toEqual(['widgetDevice/inst1']);
  });

  it('lässt eine Registrierung eines anderen Kontos oder Einsatzes stehen', async () => {
    state.stored.inst1 = { uid: 'u2', firecallId: 'call1', widgets: ['atemschutz'] };
    expect(await revokeDeviceWidget('inst1', 'u1', 'atemschutz', { firecallId: 'call1' })).toBe(false);
    state.stored.inst1 = { uid: 'u1', firecallId: 'call2', widgets: ['atemschutz'] };
    expect(await revokeDeviceWidget('inst1', 'u1', 'atemschutz', { firecallId: 'call1' })).toBe(false);
    state.stored.inst1 = { uid: 'u1', widgets: ['zusagen'], groups: ['andere'] };
    expect(await revokeDeviceWidget('inst1', 'u1', 'zusagen', { firecallId: 'c', groupId: 'ffnd' })).toBe(false);
    expect(state.deleted).toEqual([]);
    expect(state.updated).toEqual([]);
  });
});
