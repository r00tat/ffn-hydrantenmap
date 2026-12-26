// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { rueckkehrPatch, type AtemschutzTrupp } from '../../common/atemschutz';
import type { WidgetActionRequest } from '../../common/widgetAction';
import { IntlWrapper } from '../../test-utils/intlRender';

const getDoc = vi.fn();
const getDocs = vi.fn();
vi.mock('firebase/firestore', () => ({
  collection: (_db: unknown, ...path: string[]) => ({ path: path.join('/') }),
  doc: (col: { path: string }, id: string) => ({ path: `${col.path}/${id}` }),
  query: (col: unknown, ...c: unknown[]) => ({ col, c }),
  where: (...w: unknown[]) => ({ w }),
  getDoc: (...a: unknown[]) => getDoc(...a),
  getDocs: (...a: unknown[]) => getDocs(...a),
}));
vi.mock('../firebase/firebase', () => ({ firestore: {} }));

let firecallId = 'call1';
let canWrite = true;
let hasFeature = true;
vi.mock('../../hooks/useFeature', () => ({ useFirecallFeature: () => hasFeature }));
vi.mock('../../hooks/useFirecall', () => ({ useFirecallId: () => firecallId }));
vi.mock('../../hooks/useFirecallWriteAccess', () => ({ default: () => canWrite }));

const actions = {
  druckabfrage: vi.fn(),
  einsatzauftrag: vi.fn(),
  rueckkehr: vi.fn(),
  bereitZumAbmarsch: vi.fn(),
  anlegen: vi.fn(),
  createQuick: vi.fn(),
  anSammelplatz: vi.fn(),
};
vi.mock('./useTruppActions', async () => {
  class TransitionError extends Error {
    constructor(public readonly status: string) {
      super(status);
    }
  }
  return { default: () => actions, TransitionError };
});

const { default: useAtemschutzWidgetAction } = await import('./atemschutzWidgetAction');
const { TransitionError } = await import('./useTruppActions');

const trupp: AtemschutzTrupp = {
  truppKey: 'k1',
  laufendeNummer: 1,
  truppName: 'Trupp 1',
  feuerwehr: 'FF Muster',
  mitglieder: ['Max Muster'],
  status: 'imEinsatz',
  bereitSeit: '2026-12-18T09:00:00.000Z',
  entsendetAn: 'TLF',
  ueberwachtVon: 'Maschinist',
  createdAt: '',
  createdBy: '',
  updatedAt: '',
  updatedBy: '',
};

function snapOf(data: AtemschutzTrupp | undefined, id = 't1') {
  return { id, exists: () => !!data, data: () => data };
}

const zeitpunkt = '2026-12-18T10:00:00.000Z';

function request(over: Partial<WidgetActionRequest> = {}): WidgetActionRequest {
  return {
    id: 'r1',
    type: 'atemschutz',
    firecallId: 'call1',
    action: 'druckabfrage',
    targetId: 't1',
    values: { zeitpunkt },
    ...over,
  };
}

function setup() {
  return renderHook(() => useAtemschutzWidgetAction(), { wrapper: IntlWrapper });
}

beforeEach(() => {
  vi.clearAllMocks();
  firecallId = 'call1';
  canWrite = true;
  hasFeature = true;
  getDoc.mockResolvedValue(snapOf(trupp));
  getDocs.mockResolvedValue({ docs: [{ data: () => trupp }] });
  for (const fn of Object.values(actions)) fn.mockResolvedValue(undefined);
});

describe('useAtemschutzWidgetAction', () => {
  it('legt einen Trupp an, ohne einen bestehenden zu laden', async () => {
    actions.anlegen.mockResolvedValue('neu1');
    const { result } = setup();
    const out = await result.current(
      request({
        action: 'anlegen',
        targetId: '',
        values: { truppName: 'Trupp 3', feuerwehr: 'FF Muster', mitglieder: ['Max Muster'], entsendetAn: 'TLF' },
      }),
    );
    expect(getDoc).not.toHaveBeenCalled();
    expect(actions.anlegen).toHaveBeenCalledWith({
      truppName: 'Trupp 3',
      feuerwehr: 'FF Muster',
      mitglieder: ['Max Muster'],
      entsendetAn: 'TLF',
    });
    expect(out.label).toContain('Trupp 3');
  });

  it('creates a team of the watch once, even if the server was faster', async () => {
    const create = request({ id: 'w1', action: 'anlegen', targetId: '', values: { quick: true } });
    getDocs.mockResolvedValue({ docs: [{ id: 't1', data: () => trupp }] });
    actions.createQuick.mockResolvedValue('Trupp 2');
    const { result } = setup();
    expect((await result.current(create)).label).toBe('Trupp 2 angelegt');
    expect(actions.createQuick).toHaveBeenCalledWith('w1', [expect.objectContaining({ id: 't1' })]);

    getDocs.mockResolvedValue({
      docs: [{ id: 'w1', data: () => ({ ...trupp, feuerwehr: '', truppName: 'Trupp 2' }) }],
    });
    expect((await result.current(create)).label).toBe('Trupp 2 angelegt');
    expect(actions.createQuick).toHaveBeenCalledTimes(1);
  });

  it('passes a pause on and ends the monitoring depending on the status', async () => {
    const { result } = setup();
    await result.current(request({ values: { zeitpunkt, pause: 'start' } }));
    expect(actions.druckabfrage).toHaveBeenCalledWith(
      expect.objectContaining({ id: 't1' }),
      expect.objectContaining({ pause: 'start', tagebuch: false }),
    );
    getDoc.mockResolvedValue(snapOf({ ...trupp, status: 'bereit' }));
    await result.current(request({ action: 'beenden' }));
    expect(actions.rueckkehr).toHaveBeenCalledWith(expect.anything(), { status: 'abgemeldet' });
    getDoc.mockResolvedValue(snapOf({ ...trupp, status: 'zurueck' }));
    await result.current(request({ action: 'beenden' }));
    expect(actions.anSammelplatz).toHaveBeenCalled();
  });

  it('verlangt beim Anlegen Feuerwehr und mindestens einen Namen', async () => {
    const { result } = setup();
    await expect(
      result.current(request({ action: 'anlegen', targetId: '', values: { feuerwehr: 'FF', mitglieder: [' '] } })),
    ).rejects.toThrow();
    expect(actions.anlegen).not.toHaveBeenCalled();
  });

  it('rejects a new team when the group has the module switched off', async () => {
    hasFeature = false;
    const { result } = renderHook(() => useAtemschutzWidgetAction(), { wrapper: IntlWrapper });
    await expect(
      result.current(
        request({ action: 'anlegen', targetId: '', values: { feuerwehr: 'FF', mitglieder: ['Max Muster'] } }),
      ),
    ).rejects.toThrow();
    expect(actions.anlegen).not.toHaveBeenCalled();
  });

  it('lehnt einen Auftrag für einen anderen Einsatz ab', async () => {
    const { result } = setup();
    await expect(result.current(request({ firecallId: 'call2' }))).rejects.toThrow(
      'In der App ist ein anderer Einsatz gewählt.',
    );
    expect(getDoc).not.toHaveBeenCalled();
  });

  it('wartet beim Kaltstart, bis die App ihren Einsatz kennt', async () => {
    firecallId = 'unknown';
    const { result, rerender } = setup();
    const pending = result.current(request({ values: { zeitpunkt, druck: 200 } }));
    firecallId = 'call1';
    rerender();
    await expect(pending).resolves.toEqual({ label: 'Druckabfrage FF Muster Trupp 1' });
  });

  it('lehnt ohne Schreibrecht ab', async () => {
    canWrite = false;
    const { result } = setup();
    await expect(result.current(request())).rejects.toThrow('Nur Lesezugriff');
  });

  it('meldet einen fehlenden Trupp', async () => {
    getDoc.mockResolvedValue(snapOf(undefined));
    const { result } = setup();
    await expect(result.current(request())).rejects.toThrow('Trupp nicht gefunden.');
  });

  it('lehnt eine überholte Bereitstellung ab', async () => {
    getDocs.mockResolvedValue({
      docs: [{ data: () => trupp }, { data: () => ({ ...trupp, laufendeNummer: 2 }) }],
    });
    const { result } = setup();
    await expect(result.current(request())).rejects.toThrow(
      'Der Trupp wurde inzwischen neu bereitgestellt.',
    );
    expect(actions.druckabfrage).not.toHaveBeenCalled();
  });

  it('führt die Druckabfrage wie der Dialog aus', async () => {
    const { result } = setup();
    const out = await result.current(
      request({ values: { druck: 180, amZiel: true, zeitpunkt } }),
    );
    expect(actions.druckabfrage).toHaveBeenCalledWith(
      { ...trupp, id: 't1' },
      {
        druck: 180,
        amZiel: true,
        rueckzug: undefined,
        bemerkung: undefined,
        zeitpunkt,
        tagebuch: true,
      },
    );
    expect(out).toEqual({ label: 'Druckabfrage FF Muster Trupp 1' });
  });

  it('does not record a report twice that already came over the server', async () => {
    getDoc.mockResolvedValue(
      snapOf({ ...trupp, status: 'imEinsatz', abfragen: [{ zeitpunkt, druck: 180 }] }),
    );
    const { result } = setup();
    await expect(
      result.current(request({ values: { druck: 180, zeitpunkt } })),
    ).resolves.toEqual({ label: 'Druckabfrage FF Muster Trupp 1' });
    expect(actions.druckabfrage).not.toHaveBeenCalled();
  });

  it('schreibt eine reine Druckabfrage nicht ins Tagebuch', async () => {
    const { result } = setup();
    await result.current(request({ values: { druck: 210, zeitpunkt } }));
    expect(actions.druckabfrage).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ tagebuch: false }),
    );
  });

  it('lehnt eine leere Meldung und einen unmöglichen Druck ab', async () => {
    const { result } = setup();
    await expect(result.current(request({ values: { zeitpunkt } }))).rejects.toThrow(
      'Die Meldung braucht',
    );
    await expect(
      result.current(request({ values: { druck: 500, zeitpunkt } })),
    ).rejects.toThrow('Druck zwischen 0 und 400 bar.');
    expect(actions.druckabfrage).not.toHaveBeenCalled();
  });

  it('führt den Abmarsch mit den Vorgaben des Trupps aus', async () => {
    getDoc.mockResolvedValue(snapOf({ ...trupp, status: 'bereit' }));
    const { result } = setup();
    const out = await result.current(
      request({ action: 'abmarsch', values: { druck: 300, auftrag: 'Innenangriff', zeitpunkt } }),
    );
    expect(actions.einsatzauftrag).toHaveBeenCalledWith(expect.objectContaining({ id: 't1' }), {
      entsendetAn: 'TLF',
      auftrag: 'Innenangriff',
      einsatzziel: '',
      ueberwachtVon: 'Maschinist',
      abmarschZeit: zeitpunkt,
      druckAbmarsch: 300,
    });
    expect(out).toEqual({ label: 'Abmarsch FF Muster Trupp 1' });
  });

  it('führt die Rückkehr aus', async () => {
    const { result } = setup();
    await result.current(request({ action: 'rueckkehr', values: { druck: 120, zeitpunkt } }));
    expect(actions.rueckkehr).toHaveBeenCalledWith(
      expect.objectContaining({ id: 't1' }),
      rueckkehrPatch({ rueckkehrZeit: zeitpunkt, druckRueckkehr: 120 }),
    );
  });

  it('stellt einen zurückgekehrten Trupp wieder bereit', async () => {
    getDoc.mockResolvedValue(snapOf({ ...trupp, status: 'zurueck' }));
    const { result } = setup();
    const out = await result.current(request({ action: 'bereit', values: {} }));
    expect(actions.bereitZumAbmarsch).toHaveBeenCalledWith(
      expect.objectContaining({ id: 't1', status: 'zurueck' }),
    );
    expect(out).toEqual({ label: 'FF Muster Trupp 1 bereit' });
  });

  it('nimmt ohne Zeitpunkt die aktuelle Zeit', async () => {
    const before = Date.now();
    const { result } = setup();
    await result.current(request({ action: 'rueckkehr', values: {} }));
    const patch = actions.rueckkehr.mock.calls[0][1] as { rueckkehrZeit: string };
    expect(Date.parse(patch.rueckkehrZeit)).toBeGreaterThanOrEqual(before);
  });

  it('übersetzt einen unpassenden Status', async () => {
    actions.einsatzauftrag.mockRejectedValue(new TransitionError('imEinsatz'));
    const { result } = setup();
    await expect(
      result.current(request({ action: 'abmarsch', values: { zeitpunkt } })),
    ).rejects.toThrow('Aktion passt nicht zum Status „Im Einsatz“.');
  });
});
