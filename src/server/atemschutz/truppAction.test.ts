import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AtemschutzTrupp } from '../../common/atemschutz';
import type { WidgetActionRequest } from '../../common/widgetAction';

vi.mock('server-only', () => ({}));

const { docs, plan, push } = vi.hoisted(() => ({
  docs: new Map<string, Record<string, unknown>>(),
  plan: vi.fn(async () => ({ status: 'planned' })),
  push: vi.fn(async () => undefined),
}));
vi.mock('./ueberwachungTasks', () => ({ planeUeberwachungTask: plan }));
vi.mock('../widgets/atemschutzWidgetUpdate', () => ({ sendAtemschutzWidgetUpdate: push }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { arrayUnion: (value: unknown) => ({ union: value }) },
}));
vi.mock('../firebase/admin', () => {
  let next = 0;
  const snap = (path: string) => ({
    id: path.split('/').pop(),
    exists: docs.has(path),
    data: () => docs.get(path),
  });
  const collection = (path: string): unknown => ({
    doc: (id = `new${++next}`) => ({
      id,
      path: `${path}/${id}`,
      collection: (name: string) => collection(`${path}/${id}/${name}`),
      get: async () => snap(`${path}/${id}`),
    }),
    path,
    where: (_field: string, _op: string, key: string) => ({ path, key }),
  });
  return {
    firestore: {
      collection: (name: string) => collection(name),
      runTransaction: (run: (tx: unknown) => unknown) =>
        run({
          get: async (ref: { path: string; key?: string }) =>
            ref.key || ref.path.endsWith('atemschutzTrupp')
              ? {
                  docs: [...docs]
                    .filter(([p, d]) => p.startsWith(`${ref.path}/`) && (!ref.key || d.truppKey === ref.key))
                    .map(([p]) => snap(p)),
                }
              : snap(ref.path),
          set: (ref: { path: string }, data: Record<string, unknown>) => docs.set(ref.path, data),
          update: (ref: { path: string }, data: Record<string, unknown>) =>
            docs.set(ref.path, { ...docs.get(ref.path), ...data }),
        }),
    },
  };
});

const { planTruppAction, runTruppAction } = await import('./truppAction');

const time = '2026-12-24T10:00:00.000Z';
const trupp = {
  id: 't1',
  truppKey: 'k1',
  laufendeNummer: 1,
  truppName: 'Trupp 1',
  feuerwehr: 'FF Muster',
  mitglieder: ['Max Muster'],
  status: 'imEinsatz',
  abmarschZeit: '2026-12-24T09:50:00.000Z',
} as unknown as AtemschutzTrupp;

function request(
  action: WidgetActionRequest['action'],
  values: WidgetActionRequest['values'] = {},
): WidgetActionRequest {
  return {
    id: 'r1',
    type: 'atemschutz',
    firecallId: 'fc1',
    action,
    targetId: 't1',
    values: { zeitpunkt: time, ...values },
  };
}
const planned = (r: WidgetActionRequest, over: Partial<AtemschutzTrupp> = {}) =>
  planTruppAction(r, { ...trupp, ...over }, 'uid1', '2026-12-24T10:00:05.000Z');

describe('planTruppAction', () => {
  it('records a pressure without a diary entry', () => {
    const plan = planned(request('druckabfrage', { druck: 200 }));
    expect(plan.report).toEqual({ zeitpunkt: time, druck: 200, erfasstVon: 'uid1' });
    expect(plan.patch?.ueberwachungUids).toEqual(['uid1']);
    expect(plan.diary).toEqual([]);
  });

  it('writes the first arrival and the first retreat to the diary', () => {
    expect(planned(request('druckabfrage', { amZiel: true, rueckzug: true })).diary).toEqual([
      'amZiel',
      'rueckzug',
    ]);
    expect(
      planned(request('druckabfrage', { amZiel: true }), {
        abfragen: [{ zeitpunkt: '2026-12-24T09:55:00.000Z', amZiel: true }],
      }).diary,
    ).toEqual(['meldung']);
  });

  it('does nothing for a request the page has already carried out', () => {
    expect(
      planned(request('druckabfrage', { druck: 200 }), {
        abfragen: [{ zeitpunkt: time, druck: 200 }],
      }),
    ).toEqual({ diary: [] });
    expect(planned(request('abmarsch'), { abmarschZeit: time })).toEqual({ diary: [] });
    expect(
      planned(request('rueckkehr'), { status: 'zurueck', rueckkehrZeit: time }),
    ).toEqual({ diary: [] });
  });

  it('records a pause without a diary entry, like the page', () => {
    const plan = planned(request('druckabfrage', { pause: 'start' }));
    expect(plan.report).toMatchObject({ pause: 'start' });
    expect(plan.diary).toEqual([]);
  });

  it('dismisses a team that is not deployed', () => {
    for (const status of ['bereit', 'zugeteilt', 'zurueck'] as const) {
      expect(planned(request('beenden'), { status }).patch).toEqual({ status: 'abgemeldet' });
    }
    expect(planned(request('beenden'), { status: 'abgemeldet' })).toEqual({ diary: [] });
    expect(() => planned(request('beenden'))).toThrow('Aktion passt nicht zum Status');
  });

  it('hands a team over to the staging area', () => {
    const now = '2026-12-24T10:00:05.000Z';
    expect(planned(request('assp'), { status: 'zurueck', ueberwachungSeit: now }).patch).toEqual({
      status: 'zurueck',
      ueberwachungBis: now,
    });
    expect(planned(request('assp'), { status: 'zugeteilt' }).patch).toMatchObject({ status: 'bereit' });
    expect(planned(request('assp'), { status: 'zurueck', ueberwachungBis: now }).patch).toBeUndefined();
    expect(() => planned(request('assp'))).toThrow('Aktion passt nicht zum Status');
  });

  it('rejects what does not fit the status or is implausible', () => {
    expect(() => planned(request('abmarsch'))).toThrow('Aktion passt nicht zum Status');
    expect(() => planned(request('druckabfrage', { druck: 200 }), { status: 'zurueck' })).toThrow(
      'Aktion passt nicht zum Status',
    );
    expect(() => planned(request('druckabfrage', { druck: 500 }))).toThrow('400 bar');
    expect(() => planned(request('druckabfrage'))).toThrow('Die Meldung braucht');
    expect(() => planned(request('anlegen'))).toThrow('Ungültiger Auftrag');
  });

  it('sends a team out with the order that is already on it', () => {
    const plan = planned(request('abmarsch', { druck: 300 }), {
      status: 'zugeteilt',
      auftrag: 'Menschenrettung',
    });
    expect(plan.patch).toMatchObject({
      status: 'imEinsatz',
      abmarschZeit: time,
      druckAbmarsch: 300,
      auftrag: 'Menschenrettung',
    });
    expect(plan.diary).toEqual(['auftrag']);
  });
});

describe('runTruppAction', () => {
  beforeEach(() => {
    docs.clear();
    vi.clearAllMocks();
    docs.set('call/fc1/atemschutzTrupp/t1', { ...trupp });
  });
  const user = { uid: 'uid1', email: 'user@example.com' };
  const inCollection = (name: string) =>
    [...docs].filter(([path]) => path.startsWith(`call/fc1/${name}/`)).map(([, data]) => data);

  it('writes the return, the diary entry and the audit log, then plans the warning', async () => {
    await expect(runTruppAction(request('rueckkehr', { druck: 90 }), user)).resolves.toBe(
      'Rückkehr FF Muster Trupp 1 gespeichert',
    );
    expect(docs.get('call/fc1/atemschutzTrupp/t1')).toMatchObject({
      status: 'zurueck',
      druckRueckkehr: 90,
      updatedBy: 'uid1',
      'tagebuch.rueckkehr': expect.any(String),
    });
    expect(inCollection('item')).toEqual([
      expect.objectContaining({ type: 'diary', creator: 'user@example.com' }),
    ]);
    expect(inCollection('auditlog')).toEqual([
      expect.objectContaining({ action: 'create', user: 'user@example.com' }),
    ]);
    expect(plan).toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith('fc1');
  });

  it('provides a returned team again as a new row', async () => {
    docs.set('call/fc1/atemschutzTrupp/t1', { ...trupp, status: 'zurueck' });
    await runTruppAction(request('bereit'), user);
    expect(inCollection('atemschutzTrupp')).toContainEqual(
      expect.objectContaining({ status: 'zugeteilt', laufendeNummer: 2, truppKey: 'k1' }),
    );
  });

  it('creates a numbered team without names once per request', async () => {
    const create = { ...request('anlegen', { quick: true }), id: 'w1', targetId: '' };
    await expect(runTruppAction(create, user)).resolves.toContain('Trupp 2 angelegt');
    await expect(runTruppAction(create, user)).resolves.toContain('Trupp 2 angelegt');
    expect(inCollection('atemschutzTrupp')).toHaveLength(2);
    expect(docs.get('call/fc1/atemschutzTrupp/w1')).toMatchObject({
      truppName: 'Trupp 2',
      feuerwehr: '',
      mitglieder: [],
      status: 'bereit',
      ueberwachungUids: ['uid1'],
      createdBy: 'uid1',
    });
    expect(push).toHaveBeenCalledWith('fc1');
  });

  it('rejects an outdated and an unknown team', async () => {
    docs.set('call/fc1/atemschutzTrupp/t2', { ...trupp, laufendeNummer: 2 });
    await expect(runTruppAction(request('rueckkehr'), user)).rejects.toThrow('neu bereitgestellt');
    docs.clear();
    await expect(runTruppAction(request('rueckkehr'), user)).rejects.toThrow('Trupp nicht gefunden');
  });
});
