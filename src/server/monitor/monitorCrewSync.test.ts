import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { state, syncMock, alarmsMock, hiddenMock } = vi.hoisted(() => ({
  hiddenMock: vi.fn(async (_groupId: string) => [] as string[]),
  state: {
    link: undefined as Record<string, unknown> | undefined,
    firecall: undefined as Record<string, unknown> | undefined,
  },
  syncMock: vi.fn(async (..._args: unknown[]) => 1),
  alarmsMock: vi.fn(async (_groupId: string) => [] as unknown[]),
}));

vi.mock('../firebase/admin', () => ({
  firestore: {
    collection: (name: string) => ({
      doc: () => ({
        get: async () => {
          const data = name === 'monitorLink' ? state.link : state.firecall;
          return { exists: !!data, data: () => data };
        },
      }),
    }),
  },
}));
vi.mock('../blaulichtsms/alarmCache', () => ({
  fetchBlaulichtSmsAlarmsCached: (groupId: string) => alarmsMock(groupId),
}));
vi.mock('../blaulichtsms/fetchAlarms', () => ({
  loadHiddenRecipients: (groupId: string) => hiddenMock(groupId),
}));
vi.mock('../crew/syncCrewFromAlarms', () => ({
  syncCrewFromAlarms: (...args: unknown[]) => syncMock(...args),
}));

import { clearMonitorCrewSync, syncMonitorCrewForToken } from './monitorCrewSync';

const TOKEN = 'a'.repeat(32);
const NOW = 1_000_000;

beforeEach(() => {
  vi.clearAllMocks();
  clearMonitorCrewSync();
  state.link = {
    groupId: 'ffnd',
    name: 'Feuerwehrhaus',
    monitorUid: 'm1',
    grantedFirecallId: 'fc1',
    grantedUntil: NOW + 60_000,
  };
  state.firecall = { group: 'ffnd', blaulichtSmsAlarmIds: ['a1'] };
  alarmsMock.mockResolvedValue([
    { alarmId: 'a1', recipients: [] },
    { alarmId: 'a9', recipients: [] },
  ]);
});

describe('syncMonitorCrewForToken', () => {
  it('gleicht die Besatzung des freigegebenen Einsatzes mit dessen Alarmen ab', async () => {
    await syncMonitorCrewForToken(TOKEN, NOW);
    expect(alarmsMock).toHaveBeenCalledWith('ffnd');
    expect(syncMock).toHaveBeenCalledWith(
      'fc1',
      [{ alarmId: 'a1', recipients: [] }],
      'Monitor Feuerwehrhaus',
      [],
      [
        { alarmId: 'a1', recipients: [] },
        { alarmId: 'a9', recipients: [] },
      ],
    );
  });

  it('gleicht je Einsatz höchstens alle 5 Sekunden ab, auch bei mehreren Monitoren', async () => {
    await Promise.all([
      syncMonitorCrewForToken(TOKEN, NOW),
      syncMonitorCrewForToken(TOKEN, NOW + 1),
    ]);
    await syncMonitorCrewForToken(TOKEN, NOW + 4_999);
    expect(syncMock).toHaveBeenCalledTimes(1);
    await syncMonitorCrewForToken(TOKEN, NOW + 5_000);
    expect(syncMock).toHaveBeenCalledTimes(2);
  });

  it('tut nichts bei ungültigem, gesperrtem oder abgelaufenem Link', async () => {
    await syncMonitorCrewForToken('kurz', NOW);
    state.link = { ...state.link, disabled: true };
    await syncMonitorCrewForToken(TOKEN, NOW);
    state.link = { ...state.link, disabled: false, grantedUntil: NOW - 1 };
    await syncMonitorCrewForToken(TOKEN, NOW);
    expect(alarmsMock).not.toHaveBeenCalled();
  });

  it('tut nichts für einen Einsatz einer anderen Gruppe oder ohne Alarm', async () => {
    state.firecall = { group: 'andere', blaulichtSmsAlarmIds: ['a1'] };
    await syncMonitorCrewForToken(TOKEN, NOW);
    state.firecall = { group: 'ffnd' };
    await syncMonitorCrewForToken(TOKEN, NOW + 10_000);
    expect(syncMock).not.toHaveBeenCalled();
  });

  it('räumt Tablets auch ab, wenn BlaulichtSMS den Alarm nicht mehr liefert', async () => {
    hiddenMock.mockResolvedValue(['RLFA Tablet']);
    alarmsMock.mockResolvedValue([]);
    await syncMonitorCrewForToken(TOKEN, NOW);
    expect(syncMock).toHaveBeenCalledWith(
      'fc1',
      [],
      'Monitor Feuerwehrhaus',
      ['RLFA Tablet'],
      [],
    );
  });
});
