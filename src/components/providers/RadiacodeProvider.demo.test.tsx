// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../hooks/useFirecallItemAdd', () => ({ default: () => vi.fn() }));

import { RADIACODE_DEMO_DEVICE, radiacodeDemo } from '../../hooks/radiacode/radiacodeDemo';
import { RadiacodeProvider, useRadiacode } from './RadiacodeProvider';

const REAL = { id: 'real', name: 'RC-103', serial: '1' };

describe('RadiacodeProvider with the simulated device', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_FIRESTORE_DB', 'ffndev');
    localStorage.setItem('radiacode.defaultDevice', JSON.stringify(REAL));
    localStorage.setItem('radiacode.autoConnect', 'false');
  });
  afterEach(() => {
    act(() => radiacodeDemo.update({ enabled: false }));
    vi.unstubAllEnvs();
    localStorage.clear();
  });

  it('connects, keeps the real device remembered and ends cleanly', async () => {
    const { result } = renderHook(() => useRadiacode(), {
      wrapper: RadiacodeProvider,
    });
    await act(async () => radiacodeDemo.update({ enabled: true, doseRate: 5 }));
    expect(result.current.status).toBe('idle');

    // The record button passes the remembered real device.
    await act(() => result.current.connectDevice(REAL));
    expect(result.current.device).toEqual(RADIACODE_DEMO_DEVICE);
    await waitFor(
      () => expect(result.current.measurement?.dosisleistung).toBeGreaterThan(4),
      { timeout: 3_000 },
    );
    await act(() => result.current.disconnect());
    await act(() => result.current.connect());
    expect(result.current.status).toBe('connected');
    expect(JSON.parse(localStorage.getItem('radiacode.defaultDevice')!)).toEqual(REAL);
    expect(localStorage.getItem('radiacode.autoConnect')).toBe('false');

    await act(async () => radiacodeDemo.update({ enabled: false }));
    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(result.current.measurement).toBeNull();
  });
});
