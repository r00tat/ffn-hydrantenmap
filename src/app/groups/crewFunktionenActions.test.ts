import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { permissionRequiredMock, setMock } = vi.hoisted(() => ({
  permissionRequiredMock: vi.fn(),
  setMock: vi.fn(async (_groupId: string, _data: unknown) => {}),
}));

vi.mock('./permissionGuard', () => ({
  actionPermissionRequired: (groupId: string, perm: string) =>
    permissionRequiredMock(groupId, perm),
}));
vi.mock('../../server/groups/crewFunktionenStore', () => ({
  crewFunktionenRef: (groupId: string) => ({ set: (data: unknown) => setMock(groupId, data) }),
}));

const { saveCrewFunktionen } = await import('./crewFunktionenActions');

beforeEach(() => {
  vi.clearAllMocks();
  permissionRequiredMock.mockResolvedValue({ user: { email: 'admin@example.org' } });
});

describe('saveCrewFunktionen', () => {
  it('verlangt personal.manage in der Gruppe', async () => {
    permissionRequiredMock.mockRejectedValue(new Error('forbidden'));
    const result = await saveCrewFunktionen({ groupId: 'g1', funktionen: [] });
    expect(result.success).toBe(false);
    expect(permissionRequiredMock).toHaveBeenCalledWith('g1', 'personal.manage');
    expect(setMock).not.toHaveBeenCalled();
  });

  it('speichert bereinigt und behält alle Grundfunktionen', async () => {
    const result = await saveCrewFunktionen({
      groupId: 'g1',
      funktionen: [
        { id: 'c-san', name: 'Sanitäter', shortForm: 'SAN', backgroundColor: 'rot', builtin: true },
      ],
    });
    expect(result.success).toBe(true);
    const [groupId, data] = setMock.mock.calls[0] as unknown as [
      string,
      { funktionen: Record<string, unknown>[]; updatedBy: string },
    ];
    expect(groupId).toBe('g1');
    expect(data.updatedBy).toBe('admin@example.org');
    expect(data.funktionen[0]).toEqual({ id: 'c-san', name: 'Sanitäter', shortForm: 'SAN' });
    expect(data.funktionen).toHaveLength(7);
    expect(data.funktionen.some((f) => 'builtin' in f)).toBe(false);
  });
});
