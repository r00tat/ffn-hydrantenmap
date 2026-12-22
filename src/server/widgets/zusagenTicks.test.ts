import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { groupHasFeature } = vi.hoisted(() => ({ groupHasFeature: vi.fn() }));
vi.mock('../groups/featureCheck', () => ({ groupHasFeature }));

const {
  getAccessToken,
  devicesForGroup,
  sendZusagenWidgetUpdate,
  syncCrewFromAlarms,
  syncFirecallCrew,
  loadHiddenRecipients,
  firecallDoc,
} = vi.hoisted(() => ({
  getAccessToken: vi.fn(),
  devicesForGroup: vi.fn(),
  sendZusagenWidgetUpdate: vi.fn(),
  syncCrewFromAlarms: vi.fn(),
  syncFirecallCrew: vi.fn(),
  loadHiddenRecipients: vi.fn(),
  firecallDoc: {
    data: undefined as Record<string, unknown> | undefined,
    error: undefined as Error | undefined,
  },
}));

vi.mock('google-auth-library', () => ({
  GoogleAuth: class {
    getAccessToken = getAccessToken;
  },
}));
vi.mock('../auth/baseUrl', () => ({
  getBaseUrl: vi.fn().mockResolvedValue('https://einsatz-dev.ffnd.at'),
}));
vi.mock('./widgetDevices', () => ({
  devicesForGroup: (...a: unknown[]) => devicesForGroup(...a),
}));
vi.mock('./zusagenWidgetUpdate', () => ({
  sendZusagenWidgetUpdate: (...a: unknown[]) => sendZusagenWidgetUpdate(...a),
}));
vi.mock('../crew/syncCrewFromAlarms', () => ({
  syncCrewFromAlarms: (...a: unknown[]) => syncCrewFromAlarms(...a),
}));
vi.mock('../crew/syncFirecallCrew', () => ({
  syncFirecallCrewFromBlaulichtSms: (...a: unknown[]) => syncFirecallCrew(...a),
}));
vi.mock('../blaulichtsms/fetchAlarms', () => ({
  loadHiddenRecipients: (...a: unknown[]) => loadHiddenRecipients(...a),
}));
vi.mock('../firebase/admin', () => ({
  firestore: {
    collection: () => ({
      doc: () => ({
        get: async () => {
          if (firecallDoc.error) throw firecallDoc.error;
          return { exists: !!firecallDoc.data, data: () => firecallDoc.data };
        },
      }),
    }),
  },
}));

import {
  nextZusagenTickAt,
  runZusagenTick,
  scheduleZusagenTick,
  startZusagenChain,
  zusagenTaskId,
} from './zusagenTicks';

const QUEUE = 'projects/demo-project/locations/europe-west1/queues/asue-dev';
const ALARM = Date.parse('2026-12-18T10:00:00.000Z');
const min = (n: number) => ALARM + n * 60_000;

function taskBody(call = 0) {
  const init = vi.mocked(fetch).mock.calls[call][1] as RequestInit;
  return JSON.parse(String(init.body)).task;
}

beforeEach(() => {
  vi.clearAllMocks();
  groupHasFeature.mockResolvedValue(true);
  process.env.ATEMSCHUTZ_TASKS_QUEUE = QUEUE;
  process.env.ATEMSCHUTZ_TASKS_INVOKER = 'invoker@demo-project.iam.gserviceaccount.com';
  getAccessToken.mockResolvedValue('test-token');
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200 }));
  firecallDoc.data = { name: 'Brand', group: 'ffnd', date: new Date(ALARM).toISOString() };
  firecallDoc.error = undefined;
  devicesForGroup.mockResolvedValue([{ installationId: 'i1' }]);
  sendZusagenWidgetUpdate.mockResolvedValue(undefined);
  syncCrewFromAlarms.mockResolvedValue(0);
  syncFirecallCrew.mockResolvedValue(0);
  loadHiddenRecipients.mockResolvedValue(['Tablet']);
});

afterEach(() => {
  delete process.env.ATEMSCHUTZ_TASKS_QUEUE;
  delete process.env.ATEMSCHUTZ_TASKS_INVOKER;
  vi.unstubAllGlobals();
});

describe('nextZusagenTickAt', () => {
  it('plant in den ersten 10 Minuten alle 10 s, auf das Raster gerundet', () => {
    expect(nextZusagenTickAt(ALARM, min(1))).toBe(min(1) + 10_000);
    expect(nextZusagenTickAt(ALARM, min(1) + 1_200)).toBe(min(1) + 10_000);
  });

  it('plant danach alle 30 s bis 20 Minuten nach dem Alarm', () => {
    expect(nextZusagenTickAt(ALARM, min(10))).toBe(min(10) + 30_000);
    expect(nextZusagenTickAt(ALARM, min(19) + 50_000)).toBeDefined();
  });

  it('endet 20 Minuten nach dem Alarm', () => {
    expect(nextZusagenTickAt(ALARM, min(20))).toBeUndefined();
    expect(nextZusagenTickAt(ALARM, min(60))).toBeUndefined();
  });

  it('rundet auf den nächsten Rasterpunkt nach now auf, damit ein später Tick keinen Schlitz überspringt', () => {
    // Beim Runden wäre aus 1:09,9 der Punkt 1:20 geworden — 1:10 fehlte.
    expect(nextZusagenTickAt(ALARM, min(1) + 9_900)).toBe(min(1) + 10_000);
    expect(nextZusagenTickAt(ALARM, min(1) + 5_000)).toBe(min(1) + 10_000);
    expect(nextZusagenTickAt(ALARM, min(11) + 20_000)).toBe(min(11) + 30_000);
    // Liegt now genau auf dem Raster, kommt der nächste Punkt, nicht now selbst.
    expect(nextZusagenTickAt(ALARM, min(11) + 30_000)).toBe(min(12));
  });

  it('bringt zwei Ketten mit verschiedenem Start auf denselben Zeitpunkt', () => {
    // Kette 1 läuft auf dem Raster, Kette 2 startet 3,7 s später.
    expect(nextZusagenTickAt(ALARM, min(2))).toBe(nextZusagenTickAt(ALARM, min(2) + 3_700));
    expect(nextZusagenTickAt(ALARM, min(12) + 30_000)).toBe(
      nextZusagenTickAt(ALARM, min(12) + 30_000 + 9_000),
    );
  });
});

describe('zusagenTaskId', () => {
  it('bildet den Namen aus Einsatz und Zeitschlitz', () => {
    expect(zusagenTaskId('call1', min(1))).toBe(`zusagen-call1-${min(1) / 10_000}`);
    expect(zusagenTaskId('a/b.c', min(1))).toMatch(/^zusagen-a_b_c-\d+$/);
  });
});

describe('scheduleZusagenTick', () => {
  it('legt den nächsten Tick als Cloud Task an', async () => {
    const result = await scheduleZusagenTick('call1', ALARM, min(1));
    expect(result).toEqual({ status: 'planned' });
    const task = taskBody();
    const at = min(1) + 10_000;
    expect(task.name).toBe(`${QUEUE}/tasks/zusagen-call1-${at / 10_000}`);
    expect(task.scheduleTime).toBe(new Date(at).toISOString());
    expect(task.httpRequest.url).toBe('https://einsatz-dev.ffnd.at/api/widgets/zusagen-tick');
    expect(JSON.parse(Buffer.from(task.httpRequest.body, 'base64').toString('utf8'))).toEqual({
      firecallId: 'call1',
      alarmAt: ALARM,
    });
  });

  it('schluckt ALREADY_EXISTS als Dublette', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false, status: 409 } as Response);
    expect(await scheduleZusagenTick('call1', ALARM, min(1))).toEqual({ status: 'duplicate' });
  });

  it('plant nach 20 Minuten nichts', async () => {
    expect(await scheduleZusagenTick('call1', ALARM, min(21))).toEqual({ status: 'ended' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('plant ohne Queue nichts', async () => {
    delete process.env.ATEMSCHUTZ_TASKS_QUEUE;
    expect(await scheduleZusagenTick('call1', ALARM, min(1))).toEqual({ status: 'notConfigured' });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('runZusagenTick', () => {
  it('ends when the group has the assignment switched off', async () => {
    groupHasFeature.mockResolvedValue(false);
    await expect(runZusagenTick({ firecallId: 'call1', alarmAt: ALARM }, min(1))).resolves.toEqual({
      status: 'ended',
      reason: 'disabled',
    });
    expect(sendZusagenWidgetUpdate).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('gleicht ab, versendet und plant den nächsten Tick', async () => {
    const result = await runZusagenTick({ firecallId: 'call1', alarmAt: ALARM }, min(3));
    expect(result).toEqual({ status: 'continued', schedule: { status: 'planned' } });
    expect(devicesForGroup).toHaveBeenCalledWith('ffnd', 'zusagen');
    expect(syncFirecallCrew).toHaveBeenCalledWith('call1', firecallDoc.data, 'Zusagen-Widget');
    expect(sendZusagenWidgetUpdate).toHaveBeenCalledWith('call1', min(3));
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('endet ohne angemeldetes Zusagen-Widget der Gruppe', async () => {
    devicesForGroup.mockResolvedValue([]);
    expect(await runZusagenTick({ firecallId: 'call1', alarmAt: ALARM }, min(3))).toEqual({
      status: 'ended',
      reason: 'noDevice',
    });
    expect(sendZusagenWidgetUpdate).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('endet 20 Minuten nach dem Alarm, ohne etwas zu lesen', async () => {
    expect(await runZusagenTick({ firecallId: 'call1', alarmAt: ALARM }, min(20))).toEqual({
      status: 'ended',
      reason: 'expired',
    });
    expect(devicesForGroup).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('endet für einen gelöschten Einsatz', async () => {
    firecallDoc.data = { group: 'ffnd', deleted: true };
    expect((await runZusagenTick({ firecallId: 'call1', alarmAt: ALARM }, min(3))).status).toBe(
      'ended',
    );
  });

  it('plant weiter, wenn das Lesen des Einsatzes vorübergehend scheitert', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    firecallDoc.error = new Error('unavailable');
    const result = await runZusagenTick({ firecallId: 'call1', alarmAt: ALARM }, min(3));
    expect(result).toEqual({ status: 'continued', schedule: { status: 'planned' }, failed: true });
    expect(sendZusagenWidgetUpdate).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('plant weiter, wenn das Lesen der Geräte vorübergehend scheitert', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    devicesForGroup.mockRejectedValue(new Error('deadline exceeded'));
    const result = await runZusagenTick({ firecallId: 'call1', alarmAt: ALARM }, min(3));
    expect(result.status).toBe('continued');
    expect(fetch).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('endet für einen fehlenden Einsatz', async () => {
    firecallDoc.data = undefined;
    expect(await runZusagenTick({ firecallId: 'call1', alarmAt: ALARM }, min(3))).toEqual({
      status: 'ended',
      reason: 'noFirecall',
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('plant weiter, auch wenn der Abgleich scheitert', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    syncFirecallCrew.mockRejectedValue(new Error('blaulichtsms down'));
    const result = await runZusagenTick({ firecallId: 'call1', alarmAt: ALARM }, min(3));
    expect(result.status).toBe('continued');
    expect(sendZusagenWidgetUpdate).toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});

describe('startZusagenChain', () => {
  it('plant mit Gerät nur den ersten Tick; Abgleich und Versand macht der Tick', async () => {
    await startZusagenChain({ firecallId: 'call1', groupId: 'ffnd', alarmAt: ALARM, now: min(0) });
    expect(syncCrewFromAlarms).not.toHaveBeenCalled();
    expect(sendZusagenWidgetUpdate).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('tut ohne Zusagen-Gerät der Gruppe nichts', async () => {
    devicesForGroup.mockResolvedValue([]);
    await startZusagenChain({ firecallId: 'call1', groupId: 'ffnd', alarmAt: ALARM, now: min(0) });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('wirft nie', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    devicesForGroup.mockRejectedValue(new Error('unavailable'));
    await expect(
      startZusagenChain({ firecallId: 'call1', groupId: 'ffnd', alarmAt: ALARM }),
    ).resolves.toBeUndefined();
    warn.mockRestore();
  });
});
