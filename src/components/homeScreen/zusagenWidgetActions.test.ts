import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { guard, send } = vi.hoisted(() => ({ guard: vi.fn(), send: vi.fn() }));

vi.mock('../../app/auth', () => ({
  actionUserAuthorizedForFirecall: (...a: unknown[]) => guard(...a),
}));
vi.mock('../../server/widgets/zusagenWidgetUpdate', () => ({
  sendZusagenWidgetUpdate: (...a: unknown[]) => send(...a),
}));

import { pushZusagenWidget } from './zusagenWidgetActions';

beforeEach(() => {
  vi.clearAllMocks();
  guard.mockResolvedValue({ id: 'call1' });
  send.mockResolvedValue(undefined);
});

describe('pushZusagenWidget', () => {
  it('verlangt die Mitgliedschaft in der Gruppe des Einsatzes und versendet', async () => {
    await pushZusagenWidget('call1');
    expect(guard).toHaveBeenCalledWith('call1', { requireGroupMember: true });
    expect(send).toHaveBeenCalledWith('call1');
  });

  it('versendet nicht für einen Einsatz-Gast', async () => {
    guard.mockImplementation(async (_id: string, options?: { requireGroupMember?: boolean }) => {
      // Der Gast hat Zugriff auf den Einsatz, ist aber kein Mitglied der Gruppe.
      if (options?.requireGroupMember) throw new Error('not a member');
      return { id: 'call1' };
    });
    await expect(pushZusagenWidget('call1')).rejects.toThrow('not a member');
    expect(send).not.toHaveBeenCalled();
  });

  it('versendet nicht, wenn der Guard verweigert', async () => {
    guard.mockRejectedValue(new Error('nope'));
    await expect(pushZusagenWidget('call1')).rejects.toThrow('nope');
    expect(send).not.toHaveBeenCalled();
  });

  it('lehnt eine ungültige Einsatz-ID ab', async () => {
    await expect(pushZusagenWidget('a/b')).rejects.toThrow();
    await expect(pushZusagenWidget('')).rejects.toThrow();
    expect(guard).not.toHaveBeenCalled();
  });
});
