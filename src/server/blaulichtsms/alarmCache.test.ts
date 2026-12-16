import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const { fetchMock } = vi.hoisted(() => ({ fetchMock: vi.fn() }));
vi.mock('./fetchAlarms', () => ({ fetchBlaulichtSmsAlarms: fetchMock }));

import { clearAlarmCache, fetchBlaulichtSmsAlarmsCached } from './alarmCache';

beforeEach(() => {
  fetchMock.mockReset();
  clearAlarmCache();
});

describe('fetchBlaulichtSmsAlarmsCached', () => {
  it('teilt einen laufenden Abruf zwischen gleichzeitigen Aufrufern', async () => {
    let resolve!: (v: unknown) => void;
    fetchMock.mockReturnValue(new Promise((r) => (resolve = r)));
    const a = fetchBlaulichtSmsAlarmsCached('g1', 1000);
    const b = fetchBlaulichtSmsAlarmsCached('g1', 1000);
    resolve([{ alarmId: 'a1' }]);
    expect(await a).toEqual([{ alarmId: 'a1' }]);
    expect(await b).toEqual([{ alarmId: 'a1' }]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('liefert 5 Sekunden lang den gespeicherten Stand, danach neu', async () => {
    fetchMock.mockResolvedValueOnce([{ alarmId: 'a1' }]).mockResolvedValueOnce([{ alarmId: 'a2' }]);
    await fetchBlaulichtSmsAlarmsCached('g1', 1000);
    expect(await fetchBlaulichtSmsAlarmsCached('g1', 5999)).toEqual([{ alarmId: 'a1' }]);
    expect(await fetchBlaulichtSmsAlarmsCached('g1', 6000)).toEqual([{ alarmId: 'a2' }]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('hält Gruppen getrennt und merkt sich keine Fehler', async () => {
    fetchMock.mockRejectedValueOnce(new Error('down')).mockResolvedValue([]);
    await expect(fetchBlaulichtSmsAlarmsCached('g1', 1000)).rejects.toThrow('down');
    expect(await fetchBlaulichtSmsAlarmsCached('g1', 1001)).toEqual([]);
    await fetchBlaulichtSmsAlarmsCached('g2', 1002);
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(['g1', 'g1', 'g2']);
  });
});
