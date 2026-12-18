import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { cronRequiredMock, runTickMock } = vi.hoisted(() => ({
  cronRequiredMock: vi.fn(),
  runTickMock: vi.fn(),
}));

vi.mock('../../../../server/auth/cronRequired', () => ({ default: cronRequiredMock }));
vi.mock('../../../../server/widgets/zusagenTicks', () => ({ runZusagenTick: runTickMock }));

import { ApiException } from '../../errors';
import { POST } from './route';

function req(body: unknown = {}) {
  return { json: async () => body } as never;
}

const ALARM = Date.parse('2026-12-18T10:00:00.000Z');

describe('POST /api/widgets/zusagen-tick', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cronRequiredMock.mockResolvedValue({ email: 'invoker@example.iam' });
    runTickMock.mockResolvedValue({ status: 'continued', schedule: { status: 'planned' } });
  });

  it('lehnt Aufrufer ohne gültiges Token ab', async () => {
    cronRequiredMock.mockRejectedValue(new ApiException('unauthorized', { status: 401 }));
    const res = await POST(req({ firecallId: 'call1', alarmAt: ALARM }));
    expect(res.status).toBe(401);
    expect(runTickMock).not.toHaveBeenCalled();
  });

  it('führt den Tick für Einsatz und Alarmzeit aus', async () => {
    const res = await POST(req({ firecallId: 'call1', alarmAt: ALARM }));
    expect(res.status).toBe(200);
    expect(runTickMock).toHaveBeenCalledWith({ firecallId: 'call1', alarmAt: ALARM });
    expect(await res.json()).toEqual({ status: 'continued', schedule: { status: 'planned' } });
  });

  it('meldet das Ende der Kette ohne Gerät bzw. nach 20 Minuten', async () => {
    runTickMock.mockResolvedValue({ status: 'ended', reason: 'noDevice' });
    const res = await POST(req({ firecallId: 'call1', alarmAt: ALARM }));
    expect(await res.json()).toEqual({ status: 'ended', reason: 'noDevice' });
  });

  it.each([{}, { firecallId: 'call1' }, { firecallId: 'a/b', alarmAt: ALARM }, { firecallId: 'c', alarmAt: 'x' }])(
    'lehnt einen ungültigen Rumpf ab',
    async (body) => {
      const res = await POST(req(body));
      expect(res.status).toBe(400);
      expect(runTickMock).not.toHaveBeenCalled();
    },
  );

  it('antwortet mit 200, auch wenn der Tick wirft', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    runTickMock.mockRejectedValue(new Error('firestore down'));
    const res = await POST(req({ firecallId: 'call1', alarmAt: ALARM }));
    expect(res.status).toBe(200);
    warn.mockRestore();
  });
});
