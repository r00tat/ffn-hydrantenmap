import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { sendWidgetUpdate, devicesForGroup, docs, collections } = vi.hoisted(() => ({
  sendWidgetUpdate: vi.fn(),
  devicesForGroup: vi.fn(),
  docs: {} as Record<string, Record<string, unknown> | undefined>,
  collections: {} as Record<string, { id: string; data: Record<string, unknown> }[]>,
}));

vi.mock('./sendWidgetUpdate', () => ({
  sendWidgetUpdate: (...a: unknown[]) => sendWidgetUpdate(...a),
}));
vi.mock('./widgetDevices', () => ({
  devicesForGroup: (...a: unknown[]) => devicesForGroup(...a),
}));
vi.mock('../firebase/admin', () => {
  const collection = (path: string): unknown => ({
    doc: (id: string) => document(`${path}/${id}`),
    where: () => collection(path),
    get: async () => ({
      docs: (collections[path] ?? []).map((d) => ({ id: d.id, data: () => d.data })),
    }),
  });
  const document = (path: string): unknown => ({
    get: async () => ({ exists: docs[path] !== undefined, data: () => docs[path] }),
    collection: (name: string) => collection(`${path}/${name}`),
  });
  return { firestore: { collection } };
});

import { sendZusagenWidgetUpdate } from './zusagenWidgetUpdate';

const NOW = Date.parse('2026-12-18T10:05:00.000Z');

beforeEach(() => {
  vi.clearAllMocks();
  for (const key of Object.keys(docs)) delete docs[key];
  for (const key of Object.keys(collections)) delete collections[key];
  docs['call/call1'] = {
    name: 'Brand Musterstraße',
    group: 'ffnd',
    date: '2026-12-18T10:00:00.000Z',
    dispatchOrder: { name: 'B1', vehicles: ['RLF'] },
  };
  collections['call/call1/crew'] = [
    {
      id: 'p1',
      data: { recipientId: 'r1', name: 'Max Muster', vehicleId: 'v1', vehicleName: 'RLF', funktion: 'Maschinist' },
    },
  ];
  collections['call/call1/item'] = [{ id: 'v1', data: { name: 'RLF', type: 'vehicle' } }];
  devicesForGroup.mockResolvedValue([{ installationId: 'i1', uid: 'u1' }]);
  sendWidgetUpdate.mockResolvedValue(undefined);
});

describe('sendZusagenWidgetUpdate', () => {
  it('liest Besatzung, Fahrzeuge und Regeln und versendet an die Geräte der Gruppe', async () => {
    await sendZusagenWidgetUpdate('call1', NOW);
    expect(devicesForGroup).toHaveBeenCalledWith('ffnd', 'zusagen');
    expect(sendWidgetUpdate).toHaveBeenCalledWith(
      'call1',
      'zusagen',
      expect.any(Function),
      expect.objectContaining({ devices: [{ installationId: 'i1', uid: 'u1' }] }),
    );
    const build = sendWidgetUpdate.mock.calls[0][2] as (canWrite: boolean) => Record<string, unknown>;
    const state = build(true);
    expect(state).toMatchObject({
      firecallId: 'call1',
      firecallName: 'Brand Musterstraße',
      alarmAt: Date.parse('2026-12-18T10:00:00.000Z'),
      generatedAt: NOW,
      canWrite: true,
      vehicles: [{ id: 'v1', name: 'RLF' }],
      persons: [{ id: 'p1', name: 'Max Muster', v: 0, f: 'MA' }],
    });
    // Ohne Einteilungsregeln kein Vorschlag.
    expect(state).not.toHaveProperty('proposeLabel');
    expect(build(false).canWrite).toBe(false);
  });

  it('liest ohne Zusagen-Gerät nichts weiter', async () => {
    devicesForGroup.mockResolvedValue([]);
    await sendZusagenWidgetUpdate('call1', NOW);
    expect(sendWidgetUpdate).not.toHaveBeenCalled();
  });

  it('versendet für gelöschte oder fehlende Einsätze nichts', async () => {
    docs['call/call1'] = { ...docs['call/call1'], deleted: true };
    await sendZusagenWidgetUpdate('call1', NOW);
    delete docs['call/call1'];
    await sendZusagenWidgetUpdate('call1', NOW);
    expect(devicesForGroup).not.toHaveBeenCalled();
    expect(sendWidgetUpdate).not.toHaveBeenCalled();
  });

  it('wirft nie', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    devicesForGroup.mockRejectedValue(new Error('unavailable'));
    await expect(sendZusagenWidgetUpdate('call1', NOW)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
