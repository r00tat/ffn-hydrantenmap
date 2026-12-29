// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { rueckkehrPatch, type AtemschutzTrupp } from '../../common/atemschutz';

const calls: string[] = [];
const addDruckabfrage = vi.fn(async () => void calls.push('addDruckabfrage'));
const updateTrupp = vi.fn(async () => void calls.push('updateTrupp'));
const addTrupp = vi.fn(async () => {
  calls.push('addTrupp');
  return 'neu-1';
});
const updateUeberwachung = vi.fn(async () => void calls.push('updateUeberwachung'));
const schreibeTagebuch = vi.fn(async (_t: unknown, anlass: string) => {
  calls.push(`tagebuch:${anlass}`);
});
const planWarningOrQueue = vi.fn(async (_f: string, id: string) => {
  calls.push(`plan:${id}`);
});

vi.mock('./atemschutzStore', () => ({
  addDruckabfrage: (...a: unknown[]) => addDruckabfrage(...(a as [])),
  updateTrupp: (...a: unknown[]) => updateTrupp(...(a as [])),
  addTrupp: (...a: unknown[]) => addTrupp(...(a as [])),
  updateUeberwachung: (...a: unknown[]) => updateUeberwachung(...(a as [])),
}));
vi.mock('./useTruppTagebuch', () => ({ default: () => schreibeTagebuch }));
vi.mock('./ueberwachungWarnungQueue', () => ({
  planWarningOrQueue: (f: string, id: string) => planWarningOrQueue(f, id),
}));
vi.mock('../../hooks/useFirebaseLogin', () => ({ default: () => ({ uid: 'uid-1' }) }));

const { default: useTruppActions, TransitionError, ignoreTransition } = await import(
  './useTruppActions'
);

function trupp(over: Partial<AtemschutzTrupp> = {}): AtemschutzTrupp {
  return {
    id: 't1',
    truppKey: 'k1',
    laufendeNummer: 1,
    truppName: 'Trupp 1',
    feuerwehr: 'FF Muster',
    mitglieder: ['Max Muster'],
    status: 'imEinsatz',
    bereitSeit: '2026-12-18T09:00:00.000Z',
    abmarschZeit: '2026-12-18T09:50:00.000Z',
    druckAbmarsch: 300,
    createdAt: '',
    createdBy: '',
    updatedAt: '',
    updatedBy: '',
    ...over,
  };
}

function setup(onEntsendet?: () => void) {
  return renderHook(() => useTruppActions('call1', { onEntsendet })).result.current;
}

beforeEach(() => {
  vi.clearAllMocks();
  calls.length = 0;
});

describe('useTruppActions', () => {
  it('druckabfrage schreibt, trägt die Ankunft ins Tagebuch und plant', async () => {
    await setup().druckabfrage(trupp(), { druck: 180, amZiel: true });
    expect(calls).toEqual(['addDruckabfrage', 'tagebuch:amZiel', 'plan:t1']);
    expect(addDruckabfrage).toHaveBeenCalledWith(
      'call1',
      expect.objectContaining({ id: 't1' }),
      expect.objectContaining({ druck: 180, amZiel: true, erfasstVon: 'uid-1' }),
      expect.objectContaining({ userId: 'uid-1' }),
    );
  });

  it('einsatzauftrag entsendet einen bereiten Trupp', async () => {
    const onEntsendet = vi.fn();
    await setup(onEntsendet).einsatzauftrag(trupp({ status: 'bereit' }), {
      entsendetAn: 'TLF',
      auftrag: 'Innenangriff',
      einsatzziel: 'OG 2',
      ueberwachtVon: '',
      abmarschZeit: '2026-12-18T10:00:00.000Z',
      druckAbmarsch: 300,
    });
    expect(calls).toEqual(['updateTrupp', 'tagebuch:auftrag', 'plan:t1']);
    expect(updateTrupp).toHaveBeenCalledWith(
      'call1',
      't1',
      expect.objectContaining({
        status: 'imEinsatz',
        abmarschZeit: '2026-12-18T10:00:00.000Z',
        druckAbmarsch: 300,
        auftrag: 'Innenangriff',
      }),
      expect.anything(),
    );
    expect(onEntsendet).toHaveBeenCalled();
  });

  it('einsatzauftrag wirft im Einsatz und schreibt nichts', async () => {
    const err = await setup()
      .einsatzauftrag(trupp(), {
        entsendetAn: '',
        auftrag: '',
        einsatzziel: '',
        ueberwachtVon: '',
        abmarschZeit: '2026-12-18T10:00:00.000Z',
      })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(TransitionError);
    expect((err as Error).message).toBe('imEinsatz');
    expect(calls).toEqual([]);
  });

  it('rueckkehr schreibt und trägt die Rückkehr ins Tagebuch', async () => {
    const patch = rueckkehrPatch({ rueckkehrZeit: '2026-12-18T10:20:00.000Z', druckRueckkehr: 90 });
    await setup().rueckkehr(trupp(), patch);
    expect(calls).toEqual(['updateTrupp', 'tagebuch:rueckkehr', 'plan:t1']);
    expect(updateTrupp).toHaveBeenCalledWith('call1', 't1', patch, expect.anything());
  });

  it('rueckkehr wirft bei einem schon zurückgekehrten Trupp', async () => {
    const patch = rueckkehrPatch({ rueckkehrZeit: '2026-12-18T10:20:00.000Z' });
    await expect(setup().rueckkehr(trupp({ status: 'zurueck' }), patch)).rejects.toBeInstanceOf(
      TransitionError,
    );
    expect(calls).toEqual([]);
  });

  it('bereitZumAbmarsch legt eine neue Bereitstellung an und meldet sie dem Server', async () => {
    await setup().bereitZumAbmarsch(trupp({ status: 'zurueck' }));
    expect(addTrupp).toHaveBeenCalledWith(
      'call1',
      expect.objectContaining({ truppKey: 'k1', laufendeNummer: 2, status: 'zugeteilt' }),
      expect.anything(),
    );
    expect(calls).toEqual(['addTrupp', 'plan:neu-1']);
  });

  it('bereitZumAbmarsch wirft im Einsatz und nach der Übergabe an den Sammelplatz', async () => {
    const actions = setup();
    await expect(actions.bereitZumAbmarsch(trupp())).rejects.toBeInstanceOf(TransitionError);
    await expect(
      actions.bereitZumAbmarsch(
        trupp({ status: 'zurueck', ueberwachungBis: '2026-12-18T10:30:00.000Z' }),
      ),
    ).rejects.toBeInstanceOf(TransitionError);
    expect(calls).toEqual([]);
  });

  it('hands a team over to the staging area without dismissing it', async () => {
    const actions = setup();
    await actions.anSammelplatz(trupp({ status: 'zugeteilt', entsendetAn: 'LFA' }));
    expect(updateTrupp).toHaveBeenCalledWith(
      'call1', 't1', expect.objectContaining({ status: 'bereit', entsendetAn: '' }), expect.anything(),
    );
    await expect(actions.anSammelplatz(trupp())).rejects.toBeInstanceOf(TransitionError);
  });

  it.each(['bereit', 'zugeteilt', 'zurueck'] as const)('dismisses a team that is %s', async (status) => {
    await setup().dismiss(trupp({ status }));
    expect(updateTrupp).toHaveBeenCalledWith('call1', 't1', { status: 'abgemeldet' }, expect.anything());
  });

  it('druckabfrage wirft, wenn der Trupp nicht im Einsatz ist', async () => {
    await expect(
      setup().druckabfrage(trupp({ status: 'zurueck' }), { druck: 100 }),
    ).rejects.toBeInstanceOf(TransitionError);
    expect(calls).toEqual([]);
  });

  it('ignoreTransition schluckt nur den überholten Zustand', () => {
    expect(() => ignoreTransition(new TransitionError('zurueck'))).not.toThrow();
    expect(() => ignoreTransition(new Error('kaputt'))).toThrow('kaputt');
  });
});

describe('useTruppActions: new team', () => {
  it('returns the written team so that it can be started without the listener', async () => {
    const actions = setup();
    const team = await actions.anlegen({ feuerwehr: '', mitglieder: [], truppName: 'Trupp 1' });
    expect(team).toMatchObject({ id: 'neu-1', status: 'bereit', truppName: 'Trupp 1', createdBy: 'uid-1' });
    await actions.einsatzauftrag(team!, {
      entsendetAn: '',
      auftrag: '',
      einsatzziel: '',
      ueberwachtVon: '',
      abmarschZeit: '2026-12-18T10:00:00.000Z',
      druckAbmarsch: 300,
    });
    expect(calls).toEqual(['addTrupp', 'plan:neu-1', 'updateTrupp', 'tagebuch:auftrag', 'plan:neu-1']);
  });
});
