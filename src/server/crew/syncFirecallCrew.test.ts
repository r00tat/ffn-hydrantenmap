import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { alarmsMock, hiddenMock, syncMock } = vi.hoisted(() => ({
  alarmsMock: vi.fn(),
  hiddenMock: vi.fn(),
  syncMock: vi.fn(),
}));

vi.mock('../blaulichtsms/alarmCache', () => ({
  fetchBlaulichtSmsAlarmsCached: (...a: unknown[]) => alarmsMock(...a),
}));
vi.mock('../blaulichtsms/fetchAlarms', () => ({
  loadHiddenRecipients: (...a: unknown[]) => hiddenMock(...a),
}));
vi.mock('./syncCrewFromAlarms', () => ({
  syncCrewFromAlarms: (...a: unknown[]) => syncMock(...a),
}));

import { syncFirecallCrewFromBlaulichtSms } from './syncFirecallCrew';

beforeEach(() => {
  vi.clearAllMocks();
  alarmsMock.mockResolvedValue([
    { alarmId: 'a1', recipients: [] },
    { alarmId: 'fremd', recipients: [] },
  ]);
  hiddenMock.mockResolvedValue([]);
  syncMock.mockResolvedValue(2);
});

describe('syncFirecallCrewFromBlaulichtSms', () => {
  it('gleicht mit den Alarmen des Einsatzes aus dem Zwischenspeicher ab', async () => {
    const count = await syncFirecallCrewFromBlaulichtSms(
      'call1',
      { name: 'Brand', group: 'ffnd', blaulichtSmsAlarmIds: ['a1'] },
      'Zusagen-Widget',
    );
    expect(count).toBe(2);
    expect(alarmsMock).toHaveBeenCalledWith('ffnd');
    expect(syncMock).toHaveBeenCalledWith(
      'call1',
      [{ alarmId: 'a1', recipients: [] }],
      'Zusagen-Widget',
      [],
      // Alle Alarme der Gruppe: Quelle für fehlende Qualifikationen.
      [
        { alarmId: 'a1', recipients: [] },
        { alarmId: 'fremd', recipients: [] },
      ],
    );
  });

  it('tut ohne verknüpften Alarm nichts', async () => {
    expect(
      await syncFirecallCrewFromBlaulichtSms('call1', { name: 'Brand', group: 'ffnd' }, 'x'),
    ).toBe(0);
    expect(alarmsMock).not.toHaveBeenCalled();
  });

  it('ergänzt Qualifikationen auch, wenn BlaulichtSMS den Alarm nicht mehr liefert', async () => {
    await syncFirecallCrewFromBlaulichtSms(
      'call1',
      { name: 'Brand', group: 'ffnd', blaulichtSmsAlarmId: 'alt' },
      'x',
    );
    expect(syncMock).toHaveBeenCalledWith('call1', [], 'x', [], expect.any(Array));
  });

  it('tut nichts, wenn BlaulichtSMS gar keine Alarme liefert und nichts auszublenden ist', async () => {
    alarmsMock.mockResolvedValue([]);
    expect(
      await syncFirecallCrewFromBlaulichtSms(
        'call1',
        { name: 'Brand', group: 'ffnd', blaulichtSmsAlarmId: 'alt' },
        'x',
      ),
    ).toBe(0);
    expect(syncMock).not.toHaveBeenCalled();
  });
});
