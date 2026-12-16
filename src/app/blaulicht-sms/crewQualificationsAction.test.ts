import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { authorizedMock, fetchMock } = vi.hoisted(() => ({
  authorizedMock: vi.fn(),
  fetchMock: vi.fn(),
}));

vi.mock('../auth', () => ({
  actionUserAuthorizedForFirecall: (id: string) => authorizedMock(id),
}));
vi.mock('../../server/blaulichtsms/alarmCache', () => ({
  fetchBlaulichtSmsAlarmsCached: (groupId: string) => fetchMock(groupId),
}));

const { loadCrewQualifications } = await import('./crewQualificationsAction');

const recipient = (name: string, shortForm: string) => ({
  id: name,
  name,
  functions: [
    {
      functionId: `F-${shortForm}`,
      name: shortForm,
      order: 1,
      shortForm,
      backgroundHexColorCode: '#000000',
      foregroundHexColorCode: '#ffffff',
    },
  ],
});

beforeEach(() => {
  vi.clearAllMocks();
  authorizedMock.mockResolvedValue({ id: 'f1', group: 'g1' });
  fetchMock.mockResolvedValue([
    {
      alarmDate: '2026-12-10T10:00:00Z',
      recipients: [recipient('Muster Anna', 'ATS'), recipient('Beispiel Bernd', 'GK')],
    },
  ]);
});

describe('loadCrewQualifications', () => {
  it('prüft den Einsatz und liefert nur die angefragten Namen', async () => {
    const result = await loadCrewQualifications({ firecallId: 'f1', names: ['Muster Anna'] });
    expect(authorizedMock).toHaveBeenCalledWith('f1');
    expect(fetchMock).toHaveBeenCalledWith('g1');
    expect(Object.keys(result)).toEqual(['Muster Anna']);
    expect(result['Muster Anna'][0].shortForm).toBe('ATS');
  });

  it('gibt ohne Zugriff auf den Einsatz nichts heraus', async () => {
    authorizedMock.mockRejectedValue(new Error('not in group'));
    await expect(
      loadCrewQualifications({ firecallId: 'f1', names: ['Muster Anna'] }),
    ).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('liefert leer, wenn BlaulichtSMS nicht erreichbar ist', async () => {
    fetchMock.mockRejectedValue(new Error('down'));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await loadCrewQualifications({ firecallId: 'f1', names: ['Muster Anna'] })).toEqual({});
  });
});
