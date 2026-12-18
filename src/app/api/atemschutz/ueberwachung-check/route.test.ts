import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { cronRequiredMock, sendWarnungenMock, sendWidgetMock } = vi.hoisted(() => ({
  cronRequiredMock: vi.fn(),
  sendWarnungenMock: vi.fn(),
  sendWidgetMock: vi.fn(),
}));

vi.mock('../../../../server/auth/cronRequired', () => ({
  default: cronRequiredMock,
}));
vi.mock('../../../../components/Atemschutz/sendUeberwachungWarnungen', () => ({
  sendUeberwachungWarnungen: sendWarnungenMock,
}));
vi.mock('../../../../server/widgets/atemschutzWidgetUpdate', () => ({
  sendAtemschutzWidgetUpdate: sendWidgetMock,
}));

import { POST } from './route';

function req(body: unknown = {}) {
  return { json: async () => body } as any;
}

const task = (firecallId: string, truppId: string) => ({
  firecallId,
  truppId,
  status: 'scheduled',
});

describe('POST /api/atemschutz/ueberwachung-check', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cronRequiredMock.mockResolvedValue({ email: 'scheduler@example.iam' });
    sendWidgetMock.mockResolvedValue(undefined);
    sendWarnungenMock.mockResolvedValue({
      geprueft: 3,
      results: [],
      tasks: [task('call1', 'a'), task('call1', 'b'), task('call2', 'c')],
    });
  });

  it('schickt je Einsatz mit Trupps im Einsatz einmal den Widget-Stand', async () => {
    const res = await POST(req());
    expect(res.status).toBe(200);
    expect(sendWidgetMock).toHaveBeenCalledTimes(2);
    expect(sendWidgetMock).toHaveBeenCalledWith('call1');
    expect(sendWidgetMock).toHaveBeenCalledWith('call2');
  });

  it('schickt im dryRun nichts', async () => {
    sendWarnungenMock.mockResolvedValue({ geprueft: 1, results: [], tasks: [] });
    await POST(req({ dryRun: true }));
    expect(sendWidgetMock).not.toHaveBeenCalled();
  });

  it('antwortet trotzdem, wenn der Widget-Versand wirft', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    sendWidgetMock.mockRejectedValue(new Error('fcm down'));
    const res = await POST(req());
    expect(res.status).toBe(200);
    warn.mockRestore();
  });
});
