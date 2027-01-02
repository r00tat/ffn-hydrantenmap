// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEMO_PRESETS, getDemoState, updateDemo } from '../../hooks/gasdetector/demoDevice';
import {
  getPositionSimulation,
  updatePositionSimulation,
} from '../../hooks/positionSimulation';
import { renderWithIntl as render } from '../../test-utils/intlRender';
import { GasDetectorProvider, useGasDetector } from '../providers/GasDetectorProvider';
import { radiacodeDemo } from '../../hooks/radiacode/radiacodeDemo';
import { RadiacodeProvider } from '../providers/RadiacodeProvider';
import SimulationPanel from './SimulationPanel';

vi.mock('../../hooks/useFirecallItemAdd', () => ({ default: () => vi.fn() }));
vi.mock('../../hooks/gasdetector/devicePreference', () => ({
  loadAutoConnectDevice: vi.fn(async () => null),
  rememberDevice: vi.fn(async () => {}),
  disableAutoConnect: vi.fn(async () => {}),
}));

function Probe() {
  const { reading, status } = useGasDetector();
  return (
    <output>{`${status} ${reading?.channels[0].value ?? 'none'}`}</output>
  );
}
const app = (
  <GasDetectorProvider>
    <SimulationPanel />
    <Probe />
  </GasDetectorProvider>
);

describe('SimulationPanel', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_FIRESTORE_DB', 'ffndev');
    window.sessionStorage.clear();
    updateDemo({ enabled: true, minimized: false, values: DEMO_PRESETS.calm });
  });
  afterEach(() => {
    act(() => {
      updateDemo({ enabled: false });
      updatePositionSimulation({ enabled: false });
      radiacodeDemo.update({ enabled: false });
    });
    vi.unstubAllEnvs();
  });

  it('feeds the detector and drops the reading when it is closed', async () => {
    render(app);
    // The adapter loads asynchronously; a click before that would be lost.
    const connect = screen.getByRole('button', { name: 'Verbinden' });
    expect(connect).toBeDisabled();
    await waitFor(() => expect(connect).toBeEnabled(), { timeout: 10_000 });
    fireEvent.click(connect);
    fireEvent.click(screen.getByText('Methan'));
    await vi.waitFor(
      () => expect(screen.getByRole('status')).toHaveTextContent('connected 28'),
      { timeout: 3_000 },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Simulation beenden' }));
    expect(screen.queryByRole('region')).toBeNull();
    await vi.waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('idle none'),
    );
  });

  it('can be minimized and keeps its values', () => {
    render(app);
    fireEvent.click(screen.getByText('Methan'));
    fireEvent.click(screen.getByRole('button', { name: 'Minimieren' }));
    expect(screen.queryByRole('slider')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Simulation öffnen' }));
    expect(getDemoState().values.ch4).toBe(28);
    expect(screen.getByRole('slider', { name: 'CH4' })).toHaveValue('28');
  });

  it('controls the position independently of the gas detector', () => {
    updateDemo({ enabled: false });
    updatePositionSimulation({ enabled: true, lat: 47.9, lng: 16.8 });
    render(app);
    expect(screen.queryByRole('button', { name: 'Verbinden' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Osten' }));
    expect(getPositionSimulation()).toMatchObject({ heading: 90, moving: true });
    fireEvent.click(screen.getByRole('button', { name: 'Anhalten' }));
    expect(getPositionSimulation().moving).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Simulation beenden' }));
    expect(getPositionSimulation().enabled).toBe(false);
  });

  it('controls the Radiacode', async () => {
    updateDemo({ enabled: false });
    radiacodeDemo.update({ enabled: true });
    render(<RadiacodeProvider>{app}</RadiacodeProvider>);
    await act(async () => {});
    fireEvent.click(screen.getByText('Cs-137'));
    expect(radiacodeDemo.get().source).toBe('Cs-137');
    fireEvent.change(screen.getByRole('slider', { name: 'Dosisleistung' }), {
      target: { value: 2 },
    });
    expect(radiacodeDemo.get().doseRate).toBeCloseTo(100);
    fireEvent.click(screen.getByRole('button', { name: 'Simulation beenden' }));
    await act(async () => {});
    expect(radiacodeDemo.get().enabled).toBe(false);
  });

  it('shows nothing while the simulation is off', () => {
    updateDemo({ enabled: false });
    render(app);
    expect(screen.queryByText('Simulation')).toBeNull();
  });
});
