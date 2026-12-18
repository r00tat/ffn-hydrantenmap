import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Die Route ermittelt die Basis-URL über server/auth/baseUrl, das `server-only`
// importiert — außerhalb des Next-Bundlers wirft dieses Modul beim Laden.
vi.mock('server-only', () => ({}));

const { authMock, fetchAlarmsMock, createMock, startChainMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  fetchAlarmsMock: vi.fn(),
  createMock: vi.fn(),
  startChainMock: vi.fn(),
}));

vi.mock('../../../server/auth/authorizeTokenForGroup', () => ({
  authorizeTokenForGroup: authMock,
}));
vi.mock('../../../server/blaulichtsms/fetchAlarms', () => ({
  fetchBlaulichtSmsAlarms: fetchAlarmsMock,
}));
vi.mock('../../../server/blaulichtsms/createFirecallFromAlarm', () => ({
  createFirecallFromAlarm: createMock,
}));

vi.mock('../../../server/widgets/zusagenTicks', () => ({
  startZusagenChain: startChainMock,
}));

import { POST } from './route';

function makeReq(body: unknown) {
  return {
    json: async () => body,
    nextUrl: { origin: 'https://example.test' },
  } as any;
}

describe('POST /api/einsatz', () => {
  const originalNextAuthUrl = process.env.NEXTAUTH_URL;

  beforeEach(() => {
    authMock.mockReset().mockResolvedValue({ owner: 'u1', isAdmin: false, groups: ['ffnd'] });
    fetchAlarmsMock.mockReset();
    createMock.mockReset();
    startChainMock.mockReset().mockResolvedValue(undefined);
    // Default: no NEXTAUTH_URL → route falls back to req.nextUrl.origin.
    delete process.env.NEXTAUTH_URL;
  });

  afterEach(() => {
    if (originalNextAuthUrl === undefined) delete process.env.NEXTAUTH_URL;
    else process.env.NEXTAUTH_URL = originalNextAuthUrl;
  });

  it('returns 400 when group is missing', async () => {
    const res = await POST(makeReq({ alarmId: 'a1' }));
    expect(res.status).toBe(400);
  });

  it('returns 400 when neither alarmId nor latest is given', async () => {
    const res = await POST(makeReq({ group: 'ffnd' }));
    expect(res.status).toBe(400);
  });

  it('returns 400 when both alarmId and latest are given', async () => {
    const res = await POST(makeReq({ group: 'ffnd', alarmId: 'a1', latest: true }));
    expect(res.status).toBe(400);
  });

  it('creates an Einsatz from a specific alarmId and returns the url', async () => {
    fetchAlarmsMock.mockResolvedValue([{ alarmId: 'a1' }]);
    createMock.mockResolvedValue({
      id: 'fc1', name: 'B2', group: 'ffnd', blaulichtSmsAlarmId: 'a1', created: true,
    });
    const res = await POST(makeReq({ group: 'ffnd', alarmId: 'a1' }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toMatchObject({ id: 'fc1', created: true });
    expect(json.url).toBe('https://example.test/einsatz/fc1');
    expect(authMock).toHaveBeenCalledWith(expect.anything(), 'ffnd');
  });

  it('builds the url from NEXTAUTH_URL (not req origin) and trims trailing slash', async () => {
    // Behind the Cloud Run proxy req.nextUrl.origin is the internal container
    // address; the public URL must come from NEXTAUTH_URL instead.
    process.env.NEXTAUTH_URL = 'https://einsatz.ffnd.at/';
    fetchAlarmsMock.mockResolvedValue([{ alarmId: 'a1' }]);
    createMock.mockResolvedValue({
      id: 'fc1', name: 'B2', group: 'ffnd', blaulichtSmsAlarmId: 'a1', created: true,
    });
    const res = await POST(makeReq({ group: 'ffnd', alarmId: 'a1' }));
    const json = await res.json();
    expect(json.url).toBe('https://einsatz.ffnd.at/einsatz/fc1');
  });

  it('passes all alarms of the group and returns the merge fields', async () => {
    const alarms = [
      { alarmId: 'a1', alarmDate: '2026-12-07T02:40:00.000Z' },
      { alarmId: 'a2', alarmDate: '2026-12-07T02:41:00.000Z' },
    ];
    fetchAlarmsMock.mockResolvedValue(alarms);
    createMock.mockResolvedValue({
      id: 'fc1', name: 'B3', group: 'ffnd', blaulichtSmsAlarmId: 'a2',
      blaulichtSmsAlarmIds: ['a1', 'a2'], addedAlarmIds: ['a2'], created: false,
    });
    const res = await POST(makeReq({ group: 'ffnd', alarmId: 'a2' }));
    expect(fetchAlarmsMock).toHaveBeenCalledTimes(1);
    expect(createMock).toHaveBeenCalledWith(alarms[1], 'ffnd', 'u1', alarms);
    const json = await res.json();
    expect(json).toMatchObject({
      created: false,
      blaulichtSmsAlarmIds: ['a1', 'a2'],
      addedAlarmIds: ['a2'],
    });
  });

  it('returns 404 when the requested alarmId is not found', async () => {
    fetchAlarmsMock.mockResolvedValue([{ alarmId: 'other' }]);
    const res = await POST(makeReq({ group: 'ffnd', alarmId: 'missing' }));
    expect(res.status).toBe(404);
  });

  it('picks the most recent alarm by date when latest:true (sorts, not raw order)', async () => {
    fetchAlarmsMock.mockResolvedValue([
      { alarmId: 'older', alarmDate: '2026-07-20T10:00:00.000Z' },
      { alarmId: 'newest', alarmDate: '2026-07-22T10:00:00.000Z' },
    ]);
    createMock.mockResolvedValue({
      id: 'fc2', name: 'B2', group: 'ffnd', blaulichtSmsAlarmId: 'newest', created: true,
    });
    const res = await POST(makeReq({ group: 'ffnd', latest: true }));
    expect(res.status).toBe(200);
    expect(createMock).toHaveBeenCalledWith(
      { alarmId: 'newest', alarmDate: '2026-07-22T10:00:00.000Z' },
      'ffnd',
      'u1',
      [
        { alarmId: 'older', alarmDate: '2026-07-20T10:00:00.000Z' },
        { alarmId: 'newest', alarmDate: '2026-07-22T10:00:00.000Z' },
      ],
    );
  });

  it('returns 404 when latest is requested but the group has no alarms', async () => {
    fetchAlarmsMock.mockResolvedValue([]);
    const res = await POST(makeReq({ group: 'ffnd', latest: true }));
    expect(res.status).toBe(404);
  });

  it('maps ApiException status from the auth layer (403)', async () => {
    const { ApiException } = await import('../errors');
    authMock.mockRejectedValue(new ApiException('nope', { status: 403 }));
    const res = await POST(makeReq({ group: 'ffnd', alarmId: 'a1' }));
    expect(res.status).toBe(403);
  });

  it('startet die Kette des Zusagen-Widgets mit den Alarmen des Einsatzes', async () => {
    const alarms = [
      { alarmId: 'a1', alarmDate: '2026-12-07T02:40:00.000Z', recipients: [] },
      { alarmId: 'a2', alarmDate: '2026-12-07T02:41:00.000Z', recipients: [] },
      { alarmId: 'other', alarmDate: '2026-12-07T01:00:00.000Z', recipients: [] },
    ];
    fetchAlarmsMock.mockResolvedValue(alarms);
    createMock.mockResolvedValue({
      id: 'fc1', name: 'B3', group: 'ffnd', blaulichtSmsAlarmId: 'a2',
      blaulichtSmsAlarmIds: ['a1', 'a2'], addedAlarmIds: [], created: true,
    });
    const res = await POST(makeReq({ group: 'ffnd', alarmId: 'a2' }));
    expect(res.status).toBe(200);
    expect(startChainMock).toHaveBeenCalledWith({
      firecallId: 'fc1',
      groupId: 'ffnd',
      alarmAt: Date.parse('2026-12-07T02:40:00.000Z'),
    });
  });
});
