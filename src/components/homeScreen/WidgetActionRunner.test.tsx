// @vitest-environment jsdom
import { act } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../test-utils/intlRender';

let listener: ((raw: unknown) => void) | undefined;
const completeWidgetAction = vi.fn().mockResolvedValue(undefined);
const takePendingWidgetAction = vi.fn();
vi.mock('../../lib/nativeHomeScreen', () => ({
  onWidgetAction: (l: (raw: unknown) => void) => {
    listener = l;
    return () => {
      listener = undefined;
    };
  },
  completeWidgetAction: (...args: unknown[]) => completeWidgetAction(...args),
  takePendingWidgetAction: () => takePendingWidgetAction(),
}));

import WidgetActionRunner from './WidgetActionRunner';

const request = {
  id: 'req1',
  type: 'atemschutz',
  firecallId: 'call1',
  action: 'druckabfrage',
  targetId: 'trupp1',
  values: { druck: 200 },
};

const handler = vi.fn();

async function send(raw: unknown) {
  await act(async () => {
    listener?.(raw);
    await new Promise((r) => setTimeout(r, 0));
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  listener = undefined;
  takePendingWidgetAction.mockResolvedValue(undefined);
  handler.mockResolvedValue({ label: 'Druckabfrage Trupp 1' });
});

describe('WidgetActionRunner', () => {
  it('führt einen gültigen Auftrag aus und meldet Erfolg', async () => {
    renderWithIntl(<WidgetActionRunner handlers={{ atemschutz: handler }} />);
    await send(request);
    expect(handler).toHaveBeenCalledWith(expect.objectContaining({ id: 'req1' }));
    expect(completeWidgetAction).toHaveBeenCalledWith({
      id: 'req1',
      ok: true,
      message: 'Druckabfrage Trupp 1 gespeichert',
    });
  });

  it('meldet die Nachricht des Handlers statt der Standardmeldung', async () => {
    const zusagen = vi.fn().mockResolvedValue({
      label: 'Vorschlag',
      message: '7 eingeteilt, offen: GK am RLF',
    });
    renderWithIntl(<WidgetActionRunner handlers={{ zusagen }} />);
    await send({
      id: 'req-z',
      type: 'zusagen',
      firecallId: 'call1',
      action: 'propose',
      targetId: '',
      values: {},
    });
    expect(zusagen).toHaveBeenCalled();
    expect(completeWidgetAction).toHaveBeenCalledWith({
      id: 'req-z',
      ok: true,
      message: '7 eingeteilt, offen: GK am RLF',
    });
  });

  it('führt denselben Auftrag nur einmal aus', async () => {
    renderWithIntl(<WidgetActionRunner handlers={{ atemschutz: handler }} />);
    await send(request);
    await send(request);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(completeWidgetAction).toHaveBeenCalledTimes(2);
    expect(completeWidgetAction).toHaveBeenLastCalledWith({ id: 'req1', ok: true });
  });

  it('meldet einen Fehler des Handlers', async () => {
    handler.mockRejectedValue(new Error('Status passt nicht'));
    renderWithIntl(<WidgetActionRunner handlers={{ atemschutz: handler }} />);
    await send(request);
    expect(completeWidgetAction).toHaveBeenCalledWith({
      id: 'req1',
      ok: false,
      message: 'Speichern fehlgeschlagen: Status passt nicht',
    });
  });

  it('meldet einen Auftrag ohne passenden Handler als Fehler', async () => {
    renderWithIntl(<WidgetActionRunner />);
    await send(request);
    expect(completeWidgetAction).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'req1', ok: false }),
    );
  });

  it('lehnt einen ungültigen Auftrag ab, ohne den Handler zu rufen', async () => {
    renderWithIntl(<WidgetActionRunner handlers={{ atemschutz: handler }} />);
    await send({ id: 'bad', type: 'atemschutz' });
    expect(handler).not.toHaveBeenCalled();
    expect(completeWidgetAction).toHaveBeenCalledWith({
      id: 'bad',
      ok: false,
      message: 'Ungültiger Auftrag vom Widget.',
    });
  });

  it('antwortet nicht, wenn der ungültige Auftrag keine ID hat', async () => {
    renderWithIntl(<WidgetActionRunner handlers={{ atemschutz: handler }} />);
    await send({ type: 'atemschutz' });
    expect(handler).not.toHaveBeenCalled();
    expect(completeWidgetAction).not.toHaveBeenCalled();
  });

  it('führt einen beim Start wartenden Auftrag aus und zeigt eine Meldung', async () => {
    takePendingWidgetAction.mockResolvedValue(request);
    const onMessage = vi.fn();
    await act(async () => {
      renderWithIntl(
        <WidgetActionRunner handlers={{ atemschutz: handler }} onMessage={onMessage} />,
      );
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(onMessage).toHaveBeenCalledWith('Druckabfrage Trupp 1 gespeichert');
  });

  it('zeigt für Live-Aufträge keine Meldung', async () => {
    const onMessage = vi.fn();
    renderWithIntl(
      <WidgetActionRunner handlers={{ atemschutz: handler }} onMessage={onMessage} />,
    );
    await send(request);
    expect(onMessage).not.toHaveBeenCalled();
  });

  it('führt einen Auftrag, der während der Ausführung erneut ankommt, nur einmal aus', async () => {
    let resolveHandler: (v: { label: string }) => void = () => {};
    handler.mockImplementation(
      () => new Promise<{ label: string }>((r) => (resolveHandler = r)),
    );
    renderWithIntl(<WidgetActionRunner handlers={{ atemschutz: handler }} />);
    await send(request);
    await send(request);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(completeWidgetAction).not.toHaveBeenCalled();
    await act(async () => {
      resolveHandler({ label: 'Druckabfrage Trupp 1' });
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(completeWidgetAction).toHaveBeenCalledTimes(2);
    for (const call of completeWidgetAction.mock.calls) {
      expect(call[0]).toEqual({
        id: 'req1',
        ok: true,
        message: 'Druckabfrage Trupp 1 gespeichert',
      });
    }
  });

  it('meldet bei laufender Doppelzustellung denselben Fehler an beide', async () => {
    let rejectHandler: (e: Error) => void = () => {};
    handler.mockImplementation(
      () => new Promise<{ label: string }>((_, reject) => (rejectHandler = reject)),
    );
    renderWithIntl(<WidgetActionRunner handlers={{ atemschutz: handler }} />);
    await send(request);
    await send(request);
    await act(async () => {
      rejectHandler(new Error('Status passt nicht'));
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(completeWidgetAction).toHaveBeenCalledTimes(2);
    for (const call of completeWidgetAction.mock.calls) {
      expect(call[0]).toEqual({
        id: 'req1',
        ok: false,
        message: 'Speichern fehlgeschlagen: Status passt nicht',
      });
    }
  });

  it('zeigt eine Meldung für den Rückfall-Auftrag über das Ereignis (fromStart)', async () => {
    const onMessage = vi.fn();
    renderWithIntl(
      <WidgetActionRunner handlers={{ atemschutz: handler }} onMessage={onMessage} />,
    );
    await send({ ...request, fromStart: true });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(onMessage).toHaveBeenCalledWith('Druckabfrage Trupp 1 gespeichert');
  });
});
