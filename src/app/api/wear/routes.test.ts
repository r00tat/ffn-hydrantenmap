import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiException } from '../errors';

vi.mock('server-only', () => ({}));

const { user, verify, feature, quota, assistant, trupp, access, teams } = vi.hoisted(() => ({
  user: vi.fn(),
  verify: vi.fn(),
  feature: vi.fn(),
  quota: vi.fn(),
  assistant: vi.fn(),
  trupp: vi.fn(),
  access: vi.fn(),
  teams: vi.fn(),
}));
vi.mock('../../../server/auth/userRequired', () => ({ default: user }));
vi.mock('../../../server/auth/verifyUserAuthorizedForFirecall', () => ({
  verifyUserAuthorizedForFirecall: verify,
}));
vi.mock('../../../server/groups/featureCheck', () => ({ assertGroupFeature: feature }));
vi.mock('../../../server/ai/liveTokenQuota', () => ({ consumeLiveTokenQuota: quota }));
vi.mock('../../../server/ai/wearAssistant', () => ({ runWearAssistant: assistant }));
vi.mock('../../../server/atemschutz/truppAction', () => ({ runTruppAction: trupp }));
vi.mock('../../../server/widgets/widgetDevices', () => ({ widgetAccessFor: access }));
vi.mock('../../../server/widgets/atemschutzWidgetUpdate', () => ({
  loadAtemschutzWidgetState: teams,
}));

const { POST: postAssistant } = await import('./assistant/route');
const { POST: postTrupp } = await import('./trupp/route');
const { POST: postTeams } = await import('./teams/route');

const post = (body: unknown) =>
  new NextRequest('https://example.com/api/wear', { method: 'POST', body: JSON.stringify(body) });
const truppBody = {
  id: 'r1',
  type: 'atemschutz',
  firecallId: 'fc1',
  action: 'druckabfrage',
  targetId: 't1',
  values: { druck: 200 },
};

beforeEach(() => {
  vi.resetAllMocks();
  user.mockResolvedValue({ uid: 'uid1', email: 'user@example.com' });
  verify.mockResolvedValue({ id: 'fc1', group: 'ffnd' });
  quota.mockResolvedValue(true);
  assistant.mockResolvedValue('Erledigt.');
  trupp.mockResolvedValue('gespeichert');
});

describe('/api/wear', () => {
  it('requires a user and write access before doing anything', async () => {
    const calls = [
      () => postAssistant(post({ firecallId: 'fc1', text: 'Hallo' })),
      () => postTrupp(post(truppBody)),
    ];
    for (const call of calls) {
      user.mockRejectedValueOnce(new ApiException('Unauthorized', { status: 401 }));
      expect((await call()).status).toBe(401);
      verify.mockRejectedValueOnce(new ApiException('no', { status: 403 }));
      expect((await call()).status).toBe(403);
      expect(verify).toHaveBeenLastCalledWith(expect.anything(), 'fc1', { requireWrite: true });
    }
    expect(assistant).not.toHaveBeenCalled();
    expect(trupp).not.toHaveBeenCalled();
  });

  it('answers the assistant only with the module and within the quota', async () => {
    const body = { firecallId: 'fc1', text: 'Hallo', position: { lat: 47, lng: 16 } };
    const ok = await postAssistant(post(body));
    expect(await ok.json()).toEqual({ message: 'Erledigt.' });
    expect(feature).toHaveBeenCalledWith('ffnd', 'ki');

    quota.mockResolvedValueOnce(false);
    expect((await postAssistant(post(body))).status).toBe(409);
    feature.mockRejectedValueOnce(new ApiException('off', { status: 403 }));
    expect((await postAssistant(post(body))).status).toBe(403);
    expect(assistant).toHaveBeenCalledTimes(1);
  });

  it('rejects unusable requests', async () => {
    expect((await postAssistant(post({ firecallId: 'a/b', text: 'x' }))).status).toBe(400);
    expect((await postAssistant(post({ firecallId: 'fc1', text: ' ' }))).status).toBe(400);
    expect((await postTrupp(post({ ...truppBody, action: 'anlegen' }))).status).toBe(400);
    expect((await postTrupp(post({ ...truppBody, type: 'zusagen', action: 'refresh' }))).status).toBe(400);
  });

  it('creates a team only while the group uses the module', async () => {
    const create = { ...truppBody, action: 'anlegen', values: { quick: true } };
    expect((await postTrupp(post(create))).status).toBe(200);
    expect(feature).toHaveBeenCalledWith('ffnd', 'atemschutz');
    feature.mockRejectedValueOnce(new ApiException('off', { status: 403 }));
    expect((await postTrupp(post(create))).status).toBe(403);
    expect(trupp).toHaveBeenCalledTimes(1);
  });

  it('gives the current teams to everyone who may see the firecall', async () => {
    access.mockResolvedValue({ allowed: true, canWrite: false });
    teams.mockResolvedValue((canWrite: boolean) => ({ firecallId: 'fc1', canWrite }));
    const res = await postTeams(post({ firecallId: 'fc1' }));
    expect(JSON.parse((await res.json()).message)).toEqual({ firecallId: 'fc1', canWrite: false });
    expect(verify).toHaveBeenCalledWith(expect.anything(), 'fc1');

    expect((await postTeams(post({ firecallId: 'a/b' }))).status).toBe(400);
    verify.mockRejectedValueOnce(new ApiException('no', { status: 403 }));
    expect((await postTeams(post({ firecallId: 'fc1' }))).status).toBe(403);
    verify.mockResolvedValueOnce({ id: 'fc1', group: 'ffnd', deleted: true });
    expect((await postTeams(post({ firecallId: 'fc1' }))).status).toBe(404);
    expect(teams).toHaveBeenCalledTimes(1);
  });

  it('hides the details of unexpected errors', async () => {
    trupp.mockRejectedValueOnce(new Error('internal'));
    const res = await postTrupp(post(truppBody));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'request failed' });
  });
});
