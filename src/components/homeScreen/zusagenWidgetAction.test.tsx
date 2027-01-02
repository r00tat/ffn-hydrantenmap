// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WidgetActionRequest } from '../../common/widgetAction';
import { IntlWrapper } from '../../test-utils/intlRender';

const { docs, collections, batches, push, login, offline, ack } = vi.hoisted(() => ({
  docs: {} as Record<string, Record<string, unknown> | undefined>,
  collections: {} as Record<string, { id: string; data: Record<string, unknown> }[]>,
  batches: [] as { path: string; data: Record<string, unknown> }[][],
  push: vi.fn(),
  login: {
    current: {
      hasFirebaseUser: true,
      isAuthorized: true,
      groups: ['ffnd'],
      email: 'max@example.com',
    } as Record<string, unknown>,
  },
  offline: { current: false },
  /** Was `commitBatchLocal` zurückgibt: die Bestätigung des Servers. */
  ack: { current: Promise.resolve(true) as Promise<boolean> },
}));

type Ref = { path: string };
const join = (base: unknown, segments: string[]) => {
  const prefix = base && typeof base === 'object' && 'path' in base ? `${(base as Ref).path}/` : '';
  return { path: prefix + segments.join('/') };
};

vi.mock('firebase/firestore', () => ({
  collection: (base: unknown, ...segments: string[]) => join(base, segments),
  doc: (base: unknown, ...segments: string[]) => join(base, segments),
  query: (col: Ref) => col,
  where: () => ({}),
  getDoc: async (ref: Ref) => ({
    id: ref.path.split('/').at(-1),
    exists: () => docs[ref.path] !== undefined,
    data: () => docs[ref.path],
  }),
  getDocs: async (ref: Ref) => ({
    docs: (collections[ref.path] ?? []).map((d) => ({ id: d.id, data: () => d.data })),
  }),
  writeBatch: () => {
    const updates: { path: string; data: Record<string, unknown> }[] = [];
    batches.push(updates);
    return { update: (ref: Ref, data: Record<string, unknown>) => updates.push({ path: ref.path, data }) };
  },
}));
vi.mock('../firebase/firebase', () => ({ firestore: {} }));
vi.mock('../../lib/firestoreClient', () => ({
  commitBatchLocal: () => ack.current,
  updateDocLocal: vi.fn(),
}));
vi.mock('../../hooks/useFirebaseLogin', () => ({ default: () => login.current }));
vi.mock('../../lib/connectivity', () => ({ isOffline: () => offline.current }));
vi.mock('./zusagenWidgetActions', () => ({
  pushZusagenWidget: (...a: unknown[]) => push(...a),
}));

const { default: useZusagenWidgetAction, SERVER_ACK_WAIT_MS } = await import(
  './zusagenWidgetAction'
);

const crewEntry = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  id,
  data: {
    recipientId: `r-${id}`,
    name,
    vehicleId: null,
    vehicleName: '',
    funktion: 'Feuerwehrmann',
    source: 'alarm',
    ...over,
  },
});

const qual = (shortForm: string) => ({
  id: shortForm,
  shortForm,
  name: shortForm,
  order: 1,
  backgroundColor: '#000',
  color: '#fff',
});

function request(over: Partial<WidgetActionRequest>): WidgetActionRequest {
  return {
    id: 'r1',
    type: 'zusagen',
    firecallId: 'call2',
    action: 'assign',
    targetId: 'p1',
    values: {},
    ...over,
  };
}

function setup() {
  return renderHook(() => useZusagenWidgetAction(), { wrapper: IntlWrapper }).result.current;
}

beforeEach(() => {
  vi.clearAllMocks();
  for (const key of Object.keys(docs)) delete docs[key];
  for (const key of Object.keys(collections)) delete collections[key];
  batches.length = 0;
  offline.current = false;
  ack.current = Promise.resolve(true);
  login.current = {
    hasFirebaseUser: true,
    isAuthorized: true,
    groups: ['ffnd'],
    email: 'max@example.com',
  };
  push.mockResolvedValue(undefined);
  // Ein anderer Einsatz als der in der App gewählte: Der Handler kennt keinen
  // gewählten Einsatz, er nimmt den aus dem Auftrag.
  docs['call/call2'] = { name: 'Brand', group: 'ffnd', date: '2026-12-18T10:00:00.000Z' };
  collections['call/call2/crew'] = [
    crewEntry('p1', 'Max Muster', { qualifications: [qual('GK')] }),
    crewEntry('p2', 'Anna Beispiel', { vehicleId: 'v1', vehicleName: 'RLF', funktion: 'Maschinist' }),
    crewEntry('p3', 'Berta Probe', { vehicleId: 'v2', vehicleName: 'TLF' }),
  ];
  collections['call/call2/item'] = [
    { id: 'v1', data: { name: 'RLF', type: 'vehicle' } },
    { id: 'v2', data: { name: 'TLF', type: 'vehicle' } },
  ];
});

describe('useZusagenWidgetAction', () => {
  it('teilt eine Person mit Funktion ein und sendet den neuen Stand', async () => {
    const handler = setup();
    const outcome = await handler(
      request({ values: { vehicleId: 'v1', funktion: 'Gruppenkommandant' } }),
    );
    expect(outcome).toEqual({ label: 'Einteilung Max Muster' });
    expect(batches).toHaveLength(1);
    expect(batches[0]).toEqual([
      {
        path: 'call/call2/crew/p1',
        data: expect.objectContaining({
          vehicleId: 'v1',
          vehicleName: 'RLF',
          funktion: 'Gruppenkommandant',
          updatedBy: 'max@example.com',
        }),
      },
    ]);
    expect(push).toHaveBeenCalledWith('call2');
  });

  it('nimmt eine Person ab (leeres Fahrzeug)', async () => {
    await setup()(request({ targetId: 'p2', values: { vehicleId: '' } }));
    expect(batches[0][0]).toEqual({
      path: 'call/call2/crew/p2',
      data: expect.objectContaining({ vehicleId: null, vehicleName: '', funktion: 'Feuerwehrmann' }),
    });
  });

  it('lehnt unbekannte Person, unbekanntes Fahrzeug und unbekannte Funktion ab', async () => {
    const handler = setup();
    await expect(handler(request({ targetId: 'px', values: { vehicleId: 'v1' } }))).rejects.toThrow(
      'Person nicht gefunden.',
    );
    await expect(handler(request({ values: { vehicleId: 'vx' } }))).rejects.toThrow(
      'Fahrzeug nicht gefunden.',
    );
    await expect(
      handler(request({ values: { vehicleId: 'v1', funktion: 'Gibtsnicht' } })),
    ).rejects.toThrow('Unbekannte Funktion.');
    expect(batches).toHaveLength(0);
    expect(push).not.toHaveBeenCalled();
  });

  it('besetzt ein Fahrzeug nach der abgehakten Liste', async () => {
    const outcome = await setup()(
      request({
        action: 'setVehicle',
        targetId: 'v1',
        values: { personIds: ['p1', 'p3'], shownIds: ['p1', 'p2', 'p3'] },
      }),
    );
    expect(outcome).toEqual({ label: 'Besatzung RLF' });
    expect(batches[0].map((u) => [u.path, u.data.vehicleId])).toEqual([
      ['call/call2/crew/p1', 'v1'],
      ['call/call2/crew/p2', null],
      ['call/call2/crew/p3', 'v1'],
    ]);
  });

  it('nimmt niemanden ab, der in der Liste nicht zu sehen war', async () => {
    await setup()(
      request({
        action: 'setVehicle',
        targetId: 'v1',
        values: { personIds: ['p1'], shownIds: ['p1'] },
      }),
    );
    // p2 sitzt auf dem RLF, stand aber nicht in der Liste des Widgets.
    expect(batches[0].map((u) => [u.path, u.data.vehicleId])).toEqual([
      ['call/call2/crew/p1', 'v1'],
    ]);
  });

  it('schlägt vor und meldet das Ergebnis samt offenen Positionen', async () => {
    docs['groups/ffnd/groupConfig/einteilung'] = {
      stages: [
        { funktion: 'Gruppenkommandant', qualifications: [{ shortForm: 'GK' }] },
        { funktion: 'Maschinist', qualifications: [{ shortForm: 'MA' }] },
      ],
      vehicles: [
        {
          vehicleName: 'RLF',
          positions: [{ funktion: 'Gruppenkommandant' }, { funktion: 'Maschinist' }],
        },
        { vehicleName: 'TLF', positions: [{ funktion: 'Gruppenkommandant' }] },
      ],
    };
    collections['call/call2/crew'] = [
      crewEntry('p1', 'Max Muster', { qualifications: [qual('GK')] }),
      crewEntry('p2', 'Anna Beispiel', { qualifications: [qual('MA')] }),
      // One more than the RLF needs, so the TLF is staffed as well.
      crewEntry('p3', 'Otto Probe'),
    ];
    // Die am Einsatz gespeicherte Ausrückeordnung: RLF zuerst besetzt.
    docs['call/call2'] = { ...docs['call/call2'], dispatchOrder: { name: 'B1', vehicles: ['RLF', 'TLF'] } };
    const outcome = await setup()(request({ action: 'propose', targetId: '' }));
    expect(outcome).toEqual({ label: 'Vorschlag', message: '2 eingeteilt, offen: GK am TLF' });
    expect(batches[0].map((u) => [u.path, u.data.funktion])).toEqual([
      ['call/call2/crew/p1', 'Gruppenkommandant'],
      ['call/call2/crew/p2', 'Maschinist'],
    ]);
    expect(push).toHaveBeenCalledWith('call2');
  });

  it('lehnt den Vorschlag ohne Einteilungsregeln ab', async () => {
    await expect(setup()(request({ action: 'propose', targetId: '' }))).rejects.toThrow(
      'Für die Gruppe sind keine Einteilungsregeln hinterlegt.',
    );
    expect(batches).toHaveLength(0);
  });

  it('aktualisiert nur, ohne zu schreiben', async () => {
    const outcome = await setup()(request({ action: 'refresh', targetId: '' }));
    expect(outcome).toEqual({ label: 'Aktualisieren', message: 'Widget aktualisiert' });
    expect(push).toHaveBeenCalledWith('call2');
    expect(batches).toHaveLength(0);
  });

  it('lehnt Einsätze fremder Gruppen und fehlende Einsätze ab', async () => {
    const handler = setup();
    docs['call/call2'] = { name: 'Brand', group: 'andere' };
    await expect(handler(request({ values: { vehicleId: 'v1' } }))).rejects.toThrow(
      'Der Einsatz gehört zu keiner deiner Gruppen.',
    );
    delete docs['call/call2'];
    await expect(handler(request({ values: { vehicleId: 'v1' } }))).rejects.toThrow(
      'Einsatz nicht gefunden.',
    );
    expect(batches).toHaveLength(0);
  });

  it('lehnt ohne Schreibrecht ab', async () => {
    login.current = { ...login.current, isAuthorized: false };
    await expect(setup()(request({ values: { vehicleId: 'v1' } }))).rejects.toThrow(
      'Nur Lesezugriff auf diesen Einsatz.',
    );
  });

  it('speichert offline ohne Versand und sagt das', async () => {
    offline.current = true;
    const outcome = await setup()(request({ values: { vehicleId: 'v1' } }));
    expect(batches).toHaveLength(1);
    expect(push).not.toHaveBeenCalled();
    expect(outcome.message).toBe('Einteilung Max Muster offline gespeichert, wird nachgereicht');
  });

  it('sendet erst, wenn der Server den Schreibvorgang bestätigt hat', async () => {
    let confirm!: (ok: boolean) => void;
    ack.current = new Promise<boolean>((r) => (confirm = r));
    const pending = setup()(request({ values: { vehicleId: 'v1' } }));
    for (let i = 0; i < 20; i++) await Promise.resolve();
    expect(batches).toHaveLength(1);
    expect(push).not.toHaveBeenCalled();
    confirm(true);
    await expect(pending).resolves.toEqual({ label: 'Einteilung Max Muster' });
    expect(push).toHaveBeenCalledWith('call2');
  });

  it('lässt den Versand ohne Bestätigung nach dem Zeitlimit aus', async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      ack.current = new Promise<boolean>(() => {});
      const pending = setup()(request({ values: { vehicleId: 'v1' } }));
      await vi.advanceTimersByTimeAsync(SERVER_ACK_WAIT_MS);
      await expect(pending).resolves.toEqual({ label: 'Einteilung Max Muster' });
      expect(push).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
      vi.useRealTimers();
    }
  });

  it('meldet einen abgelehnten Schreibvorgang und sendet nicht', async () => {
    ack.current = Promise.resolve(false);
    await expect(setup()(request({ values: { vehicleId: 'v1' } }))).rejects.toThrow(
      'Der Server hat die Änderung abgelehnt.',
    );
    expect(push).not.toHaveBeenCalled();
  });

  it('meldet Erfolg, auch wenn der Versand an die Widgets scheitert', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    push.mockRejectedValue(new Error('server down'));
    await expect(setup()(request({ values: { vehicleId: 'v1' } }))).resolves.toEqual({
      label: 'Einteilung Max Muster',
    });
    warn.mockRestore();
  });
});
