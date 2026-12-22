// @vitest-environment jsdom
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEMO_PRESETS, getDemoState, updateDemo } from '../../hooks/gasdetector/demoDevice';
import { renderWithIntl as render } from '../../test-utils/intlRender';
import { GasDetectorProvider, useGasDetector } from '../providers/GasDetectorProvider';
import GasDemoPanel from './GasDemoPanel';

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
    <GasDemoPanel />
    <Probe />
  </GasDetectorProvider>
);

describe('GasDemoPanel', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_FIRESTORE_DB', 'ffndev');
    window.sessionStorage.clear();
    updateDemo({ enabled: true, minimized: false, values: DEMO_PRESETS.calm });
  });
  afterEach(() => {
    updateDemo({ enabled: false });
    vi.unstubAllEnvs();
  });

  it('feeds the detector and drops the reading when it is closed', async () => {
    render(app);
    await act(async () => {}); // adapter loads asynchronously
    fireEvent.click(await screen.findByRole('button', { name: 'Verbinden' }));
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

  it('shows nothing while the simulation is off', () => {
    updateDemo({ enabled: false });
    render(app);
    expect(screen.queryByText('Simulation X-am')).toBeNull();
  });
});
