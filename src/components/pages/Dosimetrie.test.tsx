// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { renderWithIntl as render } from '../../test-utils/intlRender';
import type { Diary } from '../firebase/firestore';
import { RadiacodeContextValue } from '../providers/RadiacodeProvider';

vi.mock('../../hooks/useFirecall', () => ({ useFirecallId: () => 'fc1' }));
vi.mock('../../hooks/useFirecallWriteAccess', () => ({ default: () => true }));
vi.mock('./MeasurementDiaryDialog', () => ({
  default: ({ entry }: { entry: Diary }) => (
    <div role="dialog">{`${entry.name}\n${entry.beschreibung}`}</div>
  ),
}));

vi.mock('../../hooks/useFirecallItemAdd', () => ({
  default: () => vi.fn(async () => ({ id: 'mock-doc' })),
}));

vi.mock('../providers/RadiacodeProvider', async () => {
  const actual =
    await vi.importActual<typeof import('../providers/RadiacodeProvider')>(
      '../providers/RadiacodeProvider',
    );
  return {
    ...actual,
    useRadiacode: vi.fn(),
  };
});

// Mock MUI X LineChart to avoid canvas rendering in JSDOM.
vi.mock('@mui/x-charts/LineChart', () => ({
  LineChart: ({ yAxis }: { yAxis?: { scaleType?: string }[] }) => (
    <div
      data-testid="linechart"
      data-scale={yAxis?.[0]?.scaleType ?? 'linear'}
    />
  ),
}));

import { useRadiacode } from '../providers/RadiacodeProvider';
import Dosimetrie from './Dosimetrie';

const mockedUseRadiacode = vi.mocked(useRadiacode);

function fixture(
  partial: Partial<RadiacodeContextValue> = {},
): RadiacodeContextValue {
  return {
    status: 'idle',
    device: null,
    deviceInfo: null,
    measurement: null,
    lastSampleTimestamp: null,
    history: [],
    error: null,
    scan: vi.fn(async () => null),
    connect: vi.fn(async () => {}),
    connectDevice: vi.fn(async () => {}),
    disconnect: vi.fn(async () => {}),
    spectrum: null,
    liveRecording: false,
    startLiveRecording: vi.fn(),
    stopLiveRecording: vi.fn(),
    resetLiveSpectrum: vi.fn(async () => {}),
    saveLiveSpectrum: vi.fn(async () => 'new-doc'),
    readSettings: vi.fn(async () => ({
      settings: {
        doseRateAlarm1uRh: 0,
        doseRateAlarm2uRh: 0,
        doseAlarm1uR: 0,
        doseAlarm2uR: 0,
        soundOn: true,
        soundVolume: 5,
        vibroOn: true,
        ledsOn: true,
        doseUnitsSv: true,
        countRateCpm: false,
        doseRateNSvh: false,
      },
      unsupportedFields: [],
    })),
    writeSettings: vi.fn(async () => {}),
    playSignal: vi.fn(async () => {}),
    doseReset: vi.fn(async () => {}),
    refreshConnectionState: vi.fn(async () => {}),
    ...partial,
  };
}

describe('Dosimetrie', () => {
  it('renders connect button and placeholders when disconnected', () => {
    mockedUseRadiacode.mockReturnValue(fixture());
    render(<Dosimetrie />);
    expect(screen.getByRole('button', { name: /verbinden/i })).toBeEnabled();
    expect(
      screen.queryByRole('button', { name: /trennen/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/keine messdaten/i)).toBeInTheDocument();
  });

  it('renders live values and enabled disconnect when connected', () => {
    mockedUseRadiacode.mockReturnValue(
      fixture({
        status: 'connected',
        device: { id: 'id', name: 'RC-103', serial: 'SN123' },
        measurement: {
          dosisleistung: 0.25,
          cps: 7,
          timestamp: 1000,
          dose: 456,
        },
        history: [
          { t: 0, dosisleistung: 0.2, cps: 5 },
          { t: 1000, dosisleistung: 0.25, cps: 7 },
        ],
      }),
    );
    render(<Dosimetrie />);
    expect(screen.getByText(/RC-103/)).toBeInTheDocument();
    expect(screen.getAllByText(/0\.25/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/µSv\/h/).length).toBeGreaterThan(0);
    expect(screen.getByText(/456/)).toBeInTheDocument();
    expect(screen.getByText(/^7$/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /trennen/i })).toBeEnabled();
    expect(screen.getAllByTestId('linechart').length).toBeGreaterThan(0);
  });

  it('toggles chart y-axis between linear and log', async () => {
    const user = (await import('@testing-library/user-event')).default.setup();
    mockedUseRadiacode.mockReturnValue(
      fixture({
        status: 'connected',
        device: { id: 'id', name: 'RC-103', serial: 'SN' },
        measurement: { dosisleistung: 1, cps: 1, timestamp: 1 },
        history: [{ t: 1, dosisleistung: 1, cps: 1 }],
      }),
    );
    render(<Dosimetrie />);
    // Dosisleistungs-Chart ist der erste linechart — CPS-Chart im cps-trend-Box hat immer linear scale.
    const chart = screen.getAllByTestId('linechart')[0];
    expect(chart.getAttribute('data-scale')).toBe('linear');
    await user.click(screen.getByRole('switch', { name: /log/i }));
    expect(screen.getAllByTestId('linechart')[0].getAttribute('data-scale')).toBe(
      'log',
    );
  });

  it('shows error alert on error state', () => {
    mockedUseRadiacode.mockReturnValue(
      fixture({ status: 'error', error: 'BLE denied' }),
    );
    render(<Dosimetrie />);
    expect(screen.getByText(/BLE denied/)).toBeInTheDocument();
  });

  it('Settings-Button ist disabled wenn nicht verbunden', () => {
    mockedUseRadiacode.mockReturnValue(fixture());
    render(<Dosimetrie />);
    expect(
      screen.getByRole('button', { name: /einstellungen/i }),
    ).toBeDisabled();
  });

  it('Settings-Button ist enabled wenn verbunden und oeffnet Dialog', async () => {
    const user = (await import('@testing-library/user-event')).default.setup();
    mockedUseRadiacode.mockReturnValue(
      fixture({
        status: 'connected',
        device: { id: 'id', name: 'RC-103', serial: 'SN' },
      }),
    );
    render(<Dosimetrie />);
    const btn = screen.getByRole('button', { name: /einstellungen/i });
    expect(btn).toBeEnabled();
    await user.click(btn);
    expect(
      await screen.findByText(/geräte-einstellungen/i),
    ).toBeInTheDocument();
  });
});

describe('Dosimetrie — kein Spektrum mehr', () => {
  it('rendert keinen Spektrum-Chart auch wenn spectrum vorhanden', () => {
    mockedUseRadiacode.mockReturnValue(
      fixture({
        status: 'connected',
        device: { id: 'x', name: 'RC-103', serial: 'SN' },
        spectrum: {
          durationSec: 10,
          coefficients: [0, 2.5, 0] as [number, number, number],
          counts: [1, 2, 3, 4],
          timestamp: 1000,
        },
      }),
    );
    render(<Dosimetrie />);
    expect(screen.queryByTestId('spectrum-chart')).not.toBeInTheDocument();
  });
});

describe('Dosimetrie: transfer to the diary', () => {
  const button = () =>
    screen.getByRole('button', { name: 'Ins Einsatztagebuch' });
  const connected = (
    timestamp: number,
    partial: Partial<RadiacodeContextValue> = {},
  ) =>
    fixture({
      status: 'connected',
      device: { id: 'id', name: 'RC-103', serial: 'SN' },
      measurement: { dosisleistung: 0.25, cps: 7, dose: 456, timestamp },
      ...partial,
    });

  it('opens the entry with the current readings', async () => {
    mockedUseRadiacode.mockReturnValue(connected(Date.now()));
    render(<Dosimetrie />);
    fireEvent.click(button());
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toBe(
      [
        'Strahlenmessung',
        'Gerät: RC-103 (SN)',
        'Dosisleistung: 0.25 µSv/h',
        'Gesamtdosis (akkumuliert): 456.00 µSv',
        'Zählrate: 7 cps',
      ].join('\n'),
    );
  });

  it('is disabled without a current measurement', () => {
    for (const value of [
      fixture(),
      connected(Date.now() - 20_000),
      connected(Date.now(), { status: 'reconnecting' }),
    ]) {
      mockedUseRadiacode.mockReturnValue(value);
      render(<Dosimetrie />);
      expect(button()).toBeDisabled();
      cleanup();
    }
  });
});
