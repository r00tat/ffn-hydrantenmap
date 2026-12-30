// @vitest-environment jsdom
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AtemschutzTrupp } from '../../common/atemschutz';
import { berechneStand, vorgabeGeraetesatz } from '../../common/atemschutzUeberwachung';
import { renderWithIntl } from '../../test-utils/intlRender';

const mocks = vi.hoisted(() => ({
  teams: [] as unknown[],
  play: vi.fn(() => true),
  unlock: vi.fn(),
}));
vi.mock('../../hooks/useFirebaseCollection', () => ({ default: () => mocks.teams }));
vi.mock('../../hooks/useFirebaseLogin', () => ({ default: () => ({ uid: 'me' }) }));
vi.mock('../../hooks/useFirecall', () => ({
  default: () => ({ id: 'fc1', name: 'Brand', group: 'g' }),
  useFirecallId: () => 'fc1',
}));
const NO_CYLINDERS = { flaschen: [] };
vi.mock('../../hooks/useAtemschutzGeraete', () => ({
  default: () => NO_CYLINDERS,
  useAtemschutzSearchGroupIds: () => ['g'],
}));
vi.mock('./alarmTone', () => ({
  playAlarmTone: mocks.play,
  unlockAlarmTone: mocks.unlock,
  closeAlarmTone: vi.fn(),
}));

const { default: ScbaAlarmWatcher } = await import('./ScbaAlarmWatcher');

const START = Date.parse('2026-12-30T10:00:00.000Z');
const iso = new Date(START).toISOString();
const team = (over: Partial<AtemschutzTrupp> = {}): AtemschutzTrupp => ({
  id: 't1',
  truppKey: 'k1',
  laufendeNummer: 1,
  feuerwehr: 'Musterdorf',
  mitglieder: ['Anna', 'Bernd'],
  status: 'imEinsatz',
  bereitSeit: iso,
  abmarschZeit: iso,
  druckAbmarsch: 300,
  paTyp: 'standard300',
  flaschenAnzahl: 1,
  flaschenVolumen: 6,
  fuellDruck: 300,
  ueberwachungUids: ['me'],
  createdAt: iso,
  createdBy: 'me',
  updatedAt: iso,
  updatedBy: 'me',
  ...over,
});
const RETREAT = Date.parse(
  berechneStand(team(), new Date(START), { vorgabe: vorgabeGeraetesatz([]) })!.rueckzugZeit,
);
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe('ScbaAlarmWatcher', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(RETREAT + 1_000);
    window.localStorage.clear();
    mocks.teams = [team()];
    mocks.play.mockReset();
    mocks.play.mockReturnValue(true);
  });
  afterEach(() => vi.useRealTimers());

  it('sounds at once and every 30 seconds until acknowledged', () => {
    renderWithIntl(<ScbaAlarmWatcher />);
    expect(screen.getByRole('link')).toHaveAttribute(
      'href',
      '/einsatz/fc1/atemschutzueberwachung',
    );
    expect(mocks.play).toHaveBeenCalledTimes(1);
    expect(mocks.play).toHaveBeenLastCalledWith(true);
    wait(60_000);
    expect(mocks.play).toHaveBeenCalledTimes(3);

    fireEvent.click(screen.getByRole('button', { name: /^Quittieren/ }));
    expect(screen.queryByRole('alert')).toBeNull();
    wait(120_000);
    expect(mocks.play).toHaveBeenCalledTimes(3);
  });

  it('stays acknowledged after a reload', () => {
    const { unmount } = renderWithIntl(<ScbaAlarmWatcher />);
    fireEvent.click(screen.getByRole('button', { name: /^Quittieren/ }));
    unmount();
    renderWithIntl(<ScbaAlarmWatcher />);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('alarms again when the time is reached after the early warning', () => {
    vi.setSystemTime(RETREAT - 30_000);
    renderWithIntl(<ScbaAlarmWatcher />);
    expect(mocks.play).toHaveBeenLastCalledWith(false);
    fireEvent.click(screen.getByRole('button', { name: /^Quittieren/ }));
    expect(screen.queryByRole('alert')).toBeNull();
    wait(40_000);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(mocks.play).toHaveBeenLastCalledWith(true);
  });

  it('does not sound the remaining alarm when another is acknowledged', () => {
    mocks.teams = [team(), team({ id: 't2', truppKey: 'k2' })];
    renderWithIntl(<ScbaAlarmWatcher />);
    fireEvent.click(screen.getAllByRole('button', { name: /^Quittieren/ })[0]);
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(mocks.play).toHaveBeenCalledTimes(1);
  });

  it('leaves devices alone that are not responsible', () => {
    mocks.teams = [team({ ueberwachungUids: ['other'] })];
    renderWithIntl(<ScbaAlarmWatcher />);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(mocks.play).not.toHaveBeenCalled();
  });

  it('warns for the own unit chosen on this device', () => {
    window.localStorage.setItem('asue-einheit', 'TLF');
    mocks.teams = [team({ ueberwachungUids: ['other'], entsendetAn: 'TLF' })];
    renderWithIntl(<ScbaAlarmWatcher />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('says when the browser blocks the tone', () => {
    mocks.play.mockReturnValue(false);
    renderWithIntl(<ScbaAlarmWatcher />);
    expect(screen.getByText(/Kein Ton/)).toBeInTheDocument();
    fireEvent.pointerDown(window);
    expect(mocks.unlock).toHaveBeenCalled();
    expect(screen.queryByText(/Kein Ton/)).toBeNull();
  });
});
