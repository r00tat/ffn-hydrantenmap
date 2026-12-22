import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const sendEachForMulticast = vi.fn();
const devicesFor = vi.fn();
const widgetAccessFor = vi.fn();
const deleteDeviceIf = vi.fn();
const revokeDeviceWidget = vi.fn();
const firecallGet = vi.fn();

vi.mock('firebase-admin/messaging', () => ({
  getMessaging: () => ({ sendEachForMulticast }),
}));
vi.mock('../firebase/admin', () => ({
  firestore: {
    collection: () => ({ doc: () => ({ get: firecallGet }) }),
  },
}));
vi.mock('./widgetDevices', () => ({
  devicesFor: (...a: unknown[]) => devicesFor(...a),
  widgetAccessFor: (...a: unknown[]) => widgetAccessFor(...a),
  deleteDeviceIf: (...a: unknown[]) => deleteDeviceIf(...a),
  revokeDeviceWidget: (...a: unknown[]) => revokeDeviceWidget(...a),
}));

import { sendWidgetUpdate } from './sendWidgetUpdate';

const device = (installationId: string, uid: string) => ({
  installationId,
  uid,
  token: `tok-${installationId}`,
  firecallId: 'call1',
  widgets: ['atemschutz'],
  platform: 'android',
  updatedAt: '2026-12-18T10:00:00.000Z',
});

const okResponse = (n: number) => ({
  responses: Array.from({ length: n }, () => ({ success: true })),
});

beforeEach(() => {
  vi.clearAllMocks();
  firecallGet.mockResolvedValue({ data: () => ({ group: 'ffnd' }) });
  sendEachForMulticast.mockImplementation(async ({ tokens }: { tokens: string[] }) =>
    okResponse(tokens.length),
  );
  widgetAccessFor.mockImplementation(async (uid: string) => ({
    allowed: uid !== 'gone',
    canWrite: uid !== 'reader',
  }));
});

describe('sendWidgetUpdate', () => {
  it('baut die Nutzlast je Schreibrecht einmal und versendet zwei Multicasts', async () => {
    devicesFor.mockResolvedValue([
      device('a', 'writer1'),
      device('b', 'writer2'),
      device('c', 'reader'),
    ]);
    const buildPayload = vi.fn((canWrite: boolean) => ({ canWrite }));

    await sendWidgetUpdate('call1', 'atemschutz', buildPayload);

    expect(buildPayload.mock.calls).toEqual([[true], [false]]);
    expect(sendEachForMulticast).toHaveBeenCalledTimes(2);
    const [write, read] = sendEachForMulticast.mock.calls.map((c) => c[0]);
    expect(write.tokens).toEqual(['tok-a', 'tok-b']);
    expect(JSON.parse(write.data.payload)).toEqual({ canWrite: true });
    expect(write.data).toMatchObject({ type: 'atemschutz', firecallId: 'call1', revoked: '' });
    expect(write.android).toEqual({ priority: 'high' });
    expect(write.apns).toEqual({
      headers: { 'apns-push-type': 'background', 'apns-priority': '5' },
      payload: { aps: { contentAvailable: true } },
    });
    expect(read.tokens).toEqual(['tok-c']);
    expect(JSON.parse(read.data.payload)).toEqual({ canWrite: false });
  });

  it('meldet Geräte ohne Zugriff als revoked und nimmt ihnen das Widget', async () => {
    devicesFor.mockResolvedValue([device('x', 'gone')]);
    const buildPayload = vi.fn();

    await sendWidgetUpdate('call1', 'atemschutz', buildPayload);

    expect(buildPayload).not.toHaveBeenCalled();
    expect(sendEachForMulticast).toHaveBeenCalledTimes(1);
    expect(sendEachForMulticast.mock.calls[0][0].data).toMatchObject({
      revoked: '1',
      payload: '',
    });
    expect(deleteDeviceIf).not.toHaveBeenCalled();
    // Nur für denselben Benutzer und denselben Einsatz bzw. dieselbe Gruppe.
    expect(revokeDeviceWidget).toHaveBeenCalledWith('x', 'gone', 'atemschutz', {
      firecallId: 'call1',
      groupId: 'ffnd',
    });
  });

  it('nimmt übergebene Geräte und Einsatz statt sie zu lesen', async () => {
    const devices = [{ ...device('z', 'writer'), widgets: ['zusagen'], groups: ['ffnd'] }];
    await sendWidgetUpdate('call1', 'zusagen', () => ({ ok: 1 }), {
      devices: devices as never,
      firecall: { name: 'x', group: 'ffnd' },
    });
    expect(devicesFor).not.toHaveBeenCalled();
    expect(firecallGet).not.toHaveBeenCalled();
    expect(sendEachForMulticast.mock.calls[0][0].data).toMatchObject({
      type: 'zusagen',
      firecallId: 'call1',
      revoked: '',
    });
  });

  it('löscht Geräte, deren Token FCM nicht mehr kennt', async () => {
    devicesFor.mockResolvedValue([device('a', 'w1'), device('b', 'w2')]);
    sendEachForMulticast.mockResolvedValue({
      responses: [
        { success: true },
        {
          success: false,
          error: { code: 'messaging/registration-token-not-registered' },
        },
      ],
    });

    await sendWidgetUpdate('call1', 'atemschutz', () => ({}));

    expect(deleteDeviceIf).toHaveBeenCalledTimes(1);
    const [id, predicate] = deleteDeviceIf.mock.calls[0];
    expect(id).toBe('b');
    // Nur löschen, wenn noch der gescheiterte Token gespeichert ist.
    expect(predicate({ token: 'tok-b' })).toBe(true);
    expect(predicate({ token: 'tok-neu' })).toBe(false);
  });

  it('teilt mehr als 500 Tokens auf mehrere Multicasts auf', async () => {
    devicesFor.mockResolvedValue(
      Array.from({ length: 1201 }, (_, i) => device(`d${i}`, `w${i}`)),
    );

    await sendWidgetUpdate('call1', 'atemschutz', () => ({}));

    const sizes = sendEachForMulticast.mock.calls.map((c) => c[0].tokens.length);
    expect(sizes).toEqual([500, 500, 201]);
    expect(sendEachForMulticast.mock.calls[2][0].tokens[200]).toBe('tok-d1200');
  });

  it('meldet andere Fehler mit Anzahl und Codes, ohne zu löschen', async () => {
    devicesFor.mockResolvedValue([device('a', 'w1'), device('b', 'w2'), device('c', 'w3')]);
    sendEachForMulticast.mockResolvedValue({
      responses: [
        { success: false, error: { code: 'messaging/internal-error' } },
        { success: false, error: { code: 'messaging/internal-error' } },
        { success: false, error: { code: 'messaging/message-rate-exceeded' } },
      ],
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    await sendWidgetUpdate('call1', 'atemschutz', () => ({}));

    expect(deleteDeviceIf).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    const text = String(warn.mock.calls[0][0]);
    expect(text).toContain('3');
    expect(text).toContain('messaging/internal-error, messaging/message-rate-exceeded');
    warn.mockRestore();
  });

  it('warnt bei einer Nutzlast über 3800 Bytes', async () => {
    devicesFor.mockResolvedValue([device('a', 'w1')]);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    await sendWidgetUpdate('call1', 'atemschutz', () => ({ text: 'ä'.repeat(1950) }));

    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('Bytes');
    expect(sendEachForMulticast).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('verschickt eine Nutzlast über 4096 Bytes gar nicht und warnt', async () => {
    devicesFor.mockResolvedValue([device('a', 'w1')]);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    await sendWidgetUpdate('call1', 'atemschutz', () => ({ text: 'ä'.repeat(2100) }));

    expect(sendEachForMulticast).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('nicht versendet');
    warn.mockRestore();
  });

  it('warnt nicht bei kleiner Nutzlast', async () => {
    devicesFor.mockResolvedValue([device('a', 'w1')]);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    await sendWidgetUpdate('call1', 'atemschutz', () => ({ text: 'a'.repeat(100) }));

    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('wirft nicht, wenn der Versand scheitert', async () => {
    devicesFor.mockResolvedValue([device('a', 'w1')]);
    sendEachForMulticast.mockRejectedValue(new Error('fcm down'));
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    await expect(
      sendWidgetUpdate('call1', 'atemschutz', () => ({})),
    ).resolves.toBeUndefined();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it('tut ohne Geräte nichts', async () => {
    devicesFor.mockResolvedValue([]);

    await sendWidgetUpdate('call1', 'atemschutz', () => ({}));

    expect(firecallGet).not.toHaveBeenCalled();
    expect(sendEachForMulticast).not.toHaveBeenCalled();
  });
});
