// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../test-utils/intlRender';
import {
  GasDetectorContext,
  GasDetectorContextValue,
} from '../providers/GasDetectorProvider';
import type { Diary } from '../firebase/firestore';
import Gasmessung from './Gasmessung';

vi.mock('../../hooks/useFirecall', () => ({ useFirecallId: () => 'fc1' }));
vi.mock('../../hooks/useFirecallWriteAccess', () => ({ default: () => true }));
vi.mock('./MeasurementDiaryDialog', () => ({
  default: ({ entry }: { entry: Diary }) => (
    <div role="dialog">{`${entry.name}\n${entry.beschreibung}`}</div>
  ),
}));
vi.mock('@mui/x-charts/LineChart', () => ({ LineChart: () => null }));
vi.mock('../providers/GpsProvider', () => ({
  useGpsProvider: () => ({
    weather: {
      time: Date.now(),
      source: 'TEST (1 km)',
      temperature: 8.1,
      humidity: 80,
      windSpeed: 3,
      windGust: 5,
      windDirection: 333,
    },
  }),
}));

function show(partial: Partial<GasDetectorContextValue>) {
  renderWithIntl(
    <GasDetectorContext.Provider
      value={{
        support: 'supported',
        status: 'idle',
        device: null,
        reading: null,
        history: [],
        error: null,
        failure: null,
        resumed: false,
        connect: vi.fn(),
        disconnect: vi.fn(),
        ...partial,
      }}
    >
      <Gasmessung />
    </GasDetectorContext.Provider>,
  );
}

describe('Gasmessung', () => {
  beforeEach(() => vi.useRealTimers());

  it('always shows that the device alarm comes first', () => {
    show({});
    expect(screen.getByText(/ersetzt nicht den Alarm/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Verbinden' })).toBeEnabled();
  });

  it('says why the connection was given up', () => {
    show({ failure: 'noChannels' });
    expect(screen.getByText(/Open-GATT-Lizenz/)).toBeInTheDocument();
  });

  it('asks to update an app without the plugin', () => {
    show({ support: 'appOutdated' });
    expect(screen.getByText(/Aktualisiere die App/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Verbinden' })).toBeDisabled();
  });

  it('shows the station weather next to a reading', () => {
    show({
      status: 'connected',
      reading: { timestamp: 1, deviceError: false, deviceWarning: false, channels: [] },
    });
    expect(
      screen.getByText('Wind 3 m/s aus NNW · 8,1 °C · 80 % Luftfeuchte'),
    ).toBeInTheDocument();
    expect(screen.getByText(/Wetterstation TEST \(1 km\)/)).toBeInTheDocument();
  });

  it('shows values, alarms and invalid channels', () => {
    const now = Date.now();
    const base = { cas: '', decimals: 0, updatedAt: now };
    show({
      status: 'connected',
      device: { id: 'd', name: 'X-am 2800' },
      reading: {
        timestamp: now,
        batteryPct: 15,
        deviceError: false,
        deviceWarning: true,
        channels: [
          { ...base, id: 0, gas: 'CO', unit: 'ppm', value: 120, state: 0x0a },
          { ...base, id: 1, gas: 'ch4', unit: '%UEG', value: null, state: 0 },
        ],
      },
    });
    const co = screen.getByTestId('gas-channel-0');
    expect(co).toHaveTextContent('120');
    expect(co).toHaveTextContent('A2');
    expect(co).toHaveAttribute('data-level', 'alarm');
    const ch4 = screen.getByTestId('gas-channel-1');
    expect(ch4).toHaveTextContent('CH4');
    expect(ch4).toHaveTextContent('—');
    expect(ch4).toHaveTextContent('Kein gültiger Messwert');
    expect(screen.getByText(/Gerätewarnung/)).toBeInTheDocument();
  });

  describe('transfer to the diary', () => {
    const button = () =>
      screen.getByRole('button', { name: 'Ins Einsatztagebuch' });
    const co = {
      id: 0, gas: 'CO', cas: '', unit: 'ppm', value: 120, decimals: 0, state: 0x08,
    };
    const showCo = (updatedAt: number) =>
      show({
        status: 'connected',
        device: { id: 'd', name: 'X-am 2800' },
        reading: {
          timestamp: updatedAt,
          deviceError: false,
          deviceWarning: false,
          channels: [{ ...co, updatedAt }],
        },
      });

    it('opens the entry with the current readings', async () => {
      showCo(Date.now());
      fireEvent.click(button());
      const dialog = await screen.findByRole('dialog');
      expect(dialog.textContent).toBe(
        'Gasmessung\nGerät: X-am 2800\nCO: 120 ppm (A2)',
      );
    });

    it('is disabled without a reading and with expired values', () => {
      show({});
      expect(button()).toBeDisabled();
      cleanup();
      showCo(Date.now() - 20_000);
      expect(button()).toBeDisabled();
    });
  });
});
