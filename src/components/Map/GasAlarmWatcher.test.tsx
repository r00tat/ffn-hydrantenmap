// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GasReading } from '../../hooks/gasdetector/types';
import { renderWithIntl as render } from '../../test-utils/intlRender';

const mocks = vi.hoisted(() => ({
  gas: { status: 'connected', device: { id: 'd', name: 'X-am' }, reading: null as unknown, resumed: false },
  addDiary: vi.fn(),
  showSnackbar: vi.fn(),
  canWrite: true,
}));
vi.mock('../providers/GasDetectorProvider', () => ({
  useGasDetector: () => mocks.gas,
}));
vi.mock('../providers/SnackbarProvider', () => ({
  useSnackbar: () => mocks.showSnackbar,
}));
vi.mock('../Einsatzorte/useLocationDiary', () => ({
  default: () => mocks.addDiary,
}));
vi.mock('../../hooks/useFirecall', () => ({ useFirecallId: () => 'fc1' }));
vi.mock('../../hooks/useFirecallWriteAccess', () => ({
  default: () => mocks.canWrite,
}));

import GasAlarmWatcher from './GasAlarmWatcher';

const START = 1_800_000_000_000;

function reading(value: number, state: number): GasReading {
  const now = Date.now();
  return {
    timestamp: now,
    deviceError: false,
    deviceWarning: false,
    channels: [
      { id: 1, gas: 'CO', cas: '', unit: 'ppm', value, decimals: 0, state, updatedAt: now },
    ],
  };
}

describe('GasAlarmWatcher', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: START });
    vi.clearAllMocks();
    window.localStorage.clear();
    mocks.canWrite = true;
    mocks.gas = { ...mocks.gas, status: 'connected', resumed: false, reading: reading(65, 0x0004) };
  });
  afterEach(() => vi.useRealTimers());

  it('shows the alarm and records it once', () => {
    render(<GasAlarmWatcher />);
    act(() => vi.advanceTimersByTime(3_000));
    expect(screen.getByRole('alert')).toHaveTextContent('CO 65 ppm (A2)');
    expect(mocks.addDiary).toHaveBeenCalledTimes(1);
    expect(mocks.addDiary).toHaveBeenCalledWith(
      'Gasalarm A2: CO 65 ppm',
      expect.stringContaining('X-am'),
      START,
    );
  });

  it('records the all-clear although the device stays silent', () => {
    const { rerender } = render(<GasAlarmWatcher />);
    act(() => vi.advanceTimersByTime(1_000));
    mocks.gas = { ...mocks.gas, reading: reading(5, 0) };
    rerender(<GasAlarmWatcher />);
    act(() => vi.advanceTimersByTime(11_000));
    expect(mocks.addDiary).toHaveBeenLastCalledWith(
      'Gasalarm beendet: CO 5 ppm',
      expect.any(String),
      START + 1_000,
    );
    expect(mocks.showSnackbar).toHaveBeenCalledWith('Gasalarm beendet: CO 5 ppm', 'success');
  });

  it('keeps the alarm when the connection is lost', () => {
    const { rerender } = render(<GasAlarmWatcher />);
    mocks.gas = { ...mocks.gas, status: 'reconnecting', reading: null };
    rerender(<GasAlarmWatcher />);
    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.getByRole('alert')).toHaveTextContent('Verbindung');
    expect(mocks.addDiary).toHaveBeenCalledTimes(1);
  });

  const show = (rerender: (ui: ReactElement) => void, next: object) => {
    mocks.gas = { ...mocks.gas, ...next };
    rerender(<GasAlarmWatcher />);
  };

  it('waits anew for the all-clear after a lost connection', () => {
    const { rerender } = render(<GasAlarmWatcher />);
    show(rerender, { reading: reading(5, 0) });
    act(() => vi.advanceTimersByTime(3_000));
    show(rerender, { status: 'reconnecting', reading: null });
    act(() => vi.advanceTimersByTime(60_000));
    show(rerender, { status: 'connected', reading: reading(5, 0) });
    act(() => vi.advanceTimersByTime(5_000));
    expect(mocks.addDiary).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(6_000));
    expect(mocks.addDiary).toHaveBeenLastCalledWith(
      'Gasalarm beendet: CO 5 ppm',
      expect.any(String),
      START + 63_000,
    );
  });

  it('continues a running alarm after a reload', () => {
    render(<GasAlarmWatcher />);
    const stored = window.localStorage.getItem('gasdetector.alarms')!;
    cleanup();
    window.localStorage.setItem('gasdetector.alarms', stored);
    mocks.gas = { ...mocks.gas, resumed: true };
    const { rerender } = render(<GasAlarmWatcher />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(mocks.addDiary).toHaveBeenCalledTimes(1);
    show(rerender, { reading: reading(5, 0) });
    act(() => vi.advanceTimersByTime(11_000));
    expect(mocks.addDiary).toHaveBeenCalledTimes(2);
  });

  it('does not continue the alarms of an earlier connection', () => {
    render(<GasAlarmWatcher />);
    cleanup();
    render(<GasAlarmWatcher />);
    expect(mocks.addDiary).toHaveBeenCalledTimes(2);
  });

  it('comes back with a higher stage after hiding', () => {
    mocks.gas = { ...mocks.gas, reading: reading(35, 0x0001) };
    const { rerender } = render(<GasAlarmWatcher />);
    fireEvent.click(screen.getByRole('button', { name: 'Ausblenden' }));
    act(() => vi.advanceTimersByTime(1_000));
    expect(screen.queryByRole('alert')).toBeNull();
    mocks.gas = { ...mocks.gas, reading: reading(65, 0x0004) };
    rerender(<GasAlarmWatcher />);
    expect(screen.getByRole('alert')).toHaveTextContent('A2');
  });

  it('writes nothing without write access', () => {
    mocks.canWrite = false;
    render(<GasAlarmWatcher />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(mocks.addDiary).not.toHaveBeenCalled();
  });
});
