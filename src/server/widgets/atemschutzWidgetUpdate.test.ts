import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const sendWidgetUpdate = vi.fn();
const devicesFor = vi.fn();
const firecallGet = vi.fn();
const truppGet = vi.fn();
const paths: string[] = [];

vi.mock('./sendWidgetUpdate', () => ({
  sendWidgetUpdate: (...a: unknown[]) => sendWidgetUpdate(...a),
}));
vi.mock('./widgetDevices', () => ({
  devicesFor: (...a: unknown[]) => devicesFor(...a),
}));
vi.mock('../firebase/admin', () => ({
  firestore: {
    collection: (c: string) => ({
      doc: (id: string) => {
        paths.push(`${c}/${id}`);
        return {
          get: firecallGet,
          collection: (sub: string) => {
            paths.push(`${c}/${id}/${sub}`);
            return { get: truppGet };
          },
        };
      },
    }),
  },
}));

import { sendAtemschutzWidgetUpdate } from './atemschutzWidgetUpdate';

const truppDoc = (id: string, status: string) => ({
  id,
  data: () => ({
    truppKey: id,
    laufendeNummer: 1,
    truppName: `Trupp ${id}`,
    feuerwehr: 'FF Muster',
    mitglieder: [],
    status,
    bereitSeit: '2026-12-18T09:00:00.000Z',
  }),
});

beforeEach(() => {
  vi.clearAllMocks();
  paths.length = 0;
  devicesFor.mockResolvedValue([{ installationId: 'i1' }]);
  firecallGet.mockResolvedValue({ exists: true, data: () => ({ name: 'Brand Musterstraße' }) });
  truppGet.mockResolvedValue({ docs: [truppDoc('a', 'bereit'), truppDoc('b', 'zurueck')] });
  sendWidgetUpdate.mockResolvedValue(undefined);
});

describe('sendAtemschutzWidgetUpdate', () => {
  it('liest Einsatz und Trupps und versendet den Stand je Schreibrecht', async () => {
    await sendAtemschutzWidgetUpdate('call1');
    expect(paths).toContain('call/call1/atemschutzTrupp');
    expect(sendWidgetUpdate).toHaveBeenCalledWith('call1', 'atemschutz', expect.any(Function));
    const build = sendWidgetUpdate.mock.calls[0][2] as (canWrite: boolean) => {
      canWrite: boolean;
      firecallName: string;
      trupps: { id: string }[];
    };
    const write = build(true);
    const read = build(false);
    expect(write.canWrite).toBe(true);
    expect(read.canWrite).toBe(false);
    expect(write.firecallName).toBe('Brand Musterstraße');
    expect(read.trupps).toEqual(write.trupps);
    expect(write.trupps.map((t) => t.id)).toEqual(['a', 'b']);
  });

  it('liest ohne registriertes Gerät nichts', async () => {
    devicesFor.mockResolvedValue([]);
    await sendAtemschutzWidgetUpdate('call1');
    expect(firecallGet).not.toHaveBeenCalled();
    expect(truppGet).not.toHaveBeenCalled();
    expect(sendWidgetUpdate).not.toHaveBeenCalled();
  });

  it('versendet für einen Einsatz ohne Dokument nichts', async () => {
    firecallGet.mockResolvedValue({ exists: false, data: () => undefined });
    await sendAtemschutzWidgetUpdate('call1');
    expect(sendWidgetUpdate).not.toHaveBeenCalled();
  });

  it('wirft nie, auch wenn das Lesen scheitert', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    truppGet.mockRejectedValue(new Error('unavailable'));
    await expect(sendAtemschutzWidgetUpdate('call1')).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
