// @vitest-environment jsdom
import { act, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { gruppiereTrupps, type AtemschutzTrupp } from '../../common/atemschutz';

const getWidgetRegistration = vi.fn();
const updateAtemschutzWidget = vi.fn();
const updateAtemschutzHints = vi.fn();
let changed: (() => void) | undefined;
vi.mock('../../lib/nativeHomeScreen', () => ({
  getWidgetRegistration: () => getWidgetRegistration(),
  updateAtemschutzWidget: (state: unknown) => updateAtemschutzWidget(state),
  updateAtemschutzHints: (hints: unknown) => updateAtemschutzHints(hints),
  onWidgetRegistrationChanged: (listener: () => void) => {
    changed = listener;
    return () => {
      changed = undefined;
    };
  },
}));

let firecall: Record<string, unknown> = { id: 'call1', name: 'Brand Musterstraße' };
vi.mock('../../hooks/useFirecall', () => ({ useFirecall: () => firecall }));
vi.mock('../../hooks/useFirecallWriteAccess', () => ({ default: () => true }));

const einsatzdaten = vi.fn();
vi.mock('../../hooks/useAtemschutzEinsatzdaten', () => ({
  default: (id: string) => einsatzdaten(id),
}));

vi.mock('../../hooks/useAtemschutzPersonSuggestions', () => ({
  default: () => ['Max Muster', 'Eva Beispiel'],
}));
const units = [{ id: 'v1', name: 'TLF', type: 'vehicle' }];
vi.mock('../../hooks/useFirebaseCollection', () => ({ default: () => units }));

import AtemschutzWidgetSync from './AtemschutzWidgetSync';

const trupp = (id: string, status: AtemschutzTrupp['status']): AtemschutzTrupp => ({
  id,
  truppKey: id,
  laufendeNummer: 1,
  truppName: `Trupp ${id}`,
  feuerwehr: 'FF Muster',
  mitglieder: [],
  status,
  bereitSeit: '2026-12-18T09:00:00.000Z',
  createdAt: '',
  createdBy: '',
  updatedAt: '',
  updatedBy: '',
});

let trupps = gruppiereTrupps([trupp('a', 'bereit')]);

async function flush() {
  await act(async () => {
    await Promise.resolve();
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  changed = undefined;
  firecall = { id: 'call1', name: 'Brand Musterstraße' };
  trupps = gruppiereTrupps([trupp('a', 'bereit')]);
  einsatzdaten.mockImplementation(() => ({ trupps }));
  getWidgetRegistration.mockResolvedValue({
    installationId: 'i1',
    token: 't1',
    widgets: ['atemschutz'],
  });
  updateAtemschutzWidget.mockResolvedValue(undefined);
  updateAtemschutzHints.mockResolvedValue(undefined);
  window.localStorage.clear();
});

describe('AtemschutzWidgetSync', () => {
  it('übergibt die Vorschläge für das Popup „Neuer Trupp"', async () => {
    firecall = { ...firecall, fw: 'FF Muster' };
    window.localStorage.setItem('asue-einheit', 'TLF');
    render(<AtemschutzWidgetSync />);
    await flush();
    expect(updateAtemschutzHints).toHaveBeenCalledWith({
      names: ['Max Muster', 'Eva Beispiel'],
      feuerwehren: ['FF Muster'],
      einheiten: ['TLF'],
      einheit: 'TLF',
    });
  });

  it('übergibt den Stand des gewählten Einsatzes an das Widget', async () => {
    render(<AtemschutzWidgetSync />);
    await flush();
    expect(einsatzdaten).toHaveBeenCalledWith('call1');
    expect(updateAtemschutzWidget).toHaveBeenCalledTimes(1);
    expect(updateAtemschutzWidget.mock.calls[0][0]).toMatchObject({
      firecallId: 'call1',
      firecallName: 'Brand Musterstraße',
      canWrite: true,
      more: 0,
      trupps: [{ id: 'a', name: 'FF Muster Trupp a', status: 'bereit' }],
    });
  });

  it('sendet bei gleichen Trupps nicht erneut', async () => {
    const { rerender } = render(<AtemschutzWidgetSync />);
    await flush();
    trupps = gruppiereTrupps([trupp('a', 'bereit')]);
    rerender(<AtemschutzWidgetSync />);
    await flush();
    expect(updateAtemschutzWidget).toHaveBeenCalledTimes(1);
  });

  it('sendet nach einer Änderung der Trupps', async () => {
    const { rerender } = render(<AtemschutzWidgetSync />);
    await flush();
    trupps = gruppiereTrupps([trupp('a', 'zurueck')]);
    rerender(<AtemschutzWidgetSync />);
    await flush();
    expect(updateAtemschutzWidget).toHaveBeenCalledTimes(2);
  });

  it('liest ohne Atemschutz-Widget keine Trupps und sendet nichts', async () => {
    getWidgetRegistration.mockResolvedValue({ installationId: 'i1', token: 't1', widgets: [] });
    render(<AtemschutzWidgetSync />);
    await flush();
    expect(getWidgetRegistration).toHaveBeenCalled();
    expect(einsatzdaten).not.toHaveBeenCalled();
    expect(updateAtemschutzWidget).not.toHaveBeenCalled();
  });

  it('beginnt, sobald ein Widget abgelegt wird', async () => {
    getWidgetRegistration.mockResolvedValue({ installationId: 'i1', token: 't1', widgets: [] });
    render(<AtemschutzWidgetSync />);
    await flush();
    getWidgetRegistration.mockResolvedValue({
      installationId: 'i1',
      token: 't1',
      widgets: ['atemschutz'],
    });
    await act(async () => changed?.());
    await flush();
    expect(updateAtemschutzWidget).toHaveBeenCalledTimes(1);
  });

  it('sendet ohne gewählten Einsatz nichts', async () => {
    firecall = { id: 'unknown', name: '' };
    render(<AtemschutzWidgetSync />);
    await flush();
    expect(einsatzdaten).not.toHaveBeenCalled();
    expect(updateAtemschutzWidget).not.toHaveBeenCalled();
  });
});
