import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const actionUserAuthorizedForFirecall = vi.fn();
const planeUeberwachungTask = vi.fn();
const sendAtemschutzWidgetUpdate = vi.fn();
const truppGet = vi.fn();

vi.mock('../../app/auth', () => ({
  actionUserAuthorizedForFirecall: (...a: unknown[]) => actionUserAuthorizedForFirecall(...a),
}));
vi.mock('../../server/atemschutz/ueberwachungTasks', () => ({
  planeUeberwachungTask: (...a: unknown[]) => planeUeberwachungTask(...a),
}));
vi.mock('../../server/widgets/atemschutzWidgetUpdate', () => ({
  sendAtemschutzWidgetUpdate: (...a: unknown[]) => sendAtemschutzWidgetUpdate(...a),
}));
vi.mock('../../server/firebase/admin', () => ({
  firestore: {
    collection: () => ({
      doc: () => ({ collection: () => ({ doc: () => ({ get: truppGet }) }) }),
    }),
  },
}));

import { planeUeberwachungWarnung } from './ueberwachungTaskAction';

beforeEach(() => {
  vi.clearAllMocks();
  actionUserAuthorizedForFirecall.mockResolvedValue(undefined);
  truppGet.mockResolvedValue({
    exists: true,
    id: 't1',
    data: () => ({ status: 'imEinsatz' }),
  });
  planeUeberwachungTask.mockResolvedValue({ status: 'scheduled' });
  sendAtemschutzWidgetUpdate.mockResolvedValue(undefined);
});

describe('planeUeberwachungWarnung', () => {
  it('plant und schickt danach den Stand an die Widgets', async () => {
    await expect(planeUeberwachungWarnung('call1', 't1')).resolves.toBe('scheduled');
    expect(planeUeberwachungTask).toHaveBeenCalled();
    expect(sendAtemschutzWidgetUpdate).toHaveBeenCalledWith('call1');
  });

  it('liefert den Status der Planung, auch wenn der Versand wirft', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    sendAtemschutzWidgetUpdate.mockRejectedValue(new Error('fcm down'));
    await expect(planeUeberwachungWarnung('call1', 't1')).resolves.toBe('scheduled');
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('schickt auch, wenn der Trupp gelöscht ist — die Liste hat sich geändert', async () => {
    truppGet.mockResolvedValue({ exists: false });
    await expect(planeUeberwachungWarnung('call1', 't1')).resolves.toBe('nothingDue');
    expect(planeUeberwachungTask).not.toHaveBeenCalled();
    expect(sendAtemschutzWidgetUpdate).toHaveBeenCalledWith('call1');
  });

  it('schickt bei einer krummen ID nichts', async () => {
    await expect(planeUeberwachungWarnung('call1', 'a/b')).resolves.toBe('nothingDue');
    expect(sendAtemschutzWidgetUpdate).not.toHaveBeenCalled();
  });
});
