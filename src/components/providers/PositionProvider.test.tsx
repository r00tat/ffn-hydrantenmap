// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { updatePositionSimulation } from '../../hooks/positionSimulation';

const real = vi.hoisted(() => [{ lat: 1, lng: 2 }, true, undefined, () => {}, false]);
vi.mock('../../hooks/usePosition', () => ({ default: () => real }));

import { PositionProvider, usePositionContext } from './PositionProvider';

describe('PositionProvider', () => {
  beforeEach(() => vi.stubEnv('NEXT_PUBLIC_FIRESTORE_DB', 'ffndev'));
  afterEach(() => {
    act(() => updatePositionSimulation({ enabled: false }));
    vi.unstubAllEnvs();
  });

  it('hands out the simulated position only while the simulation is on', () => {
    const { result } = renderHook(() => usePositionContext(), {
      wrapper: PositionProvider,
    });
    expect(result.current).toBe(real);
    act(() => updatePositionSimulation({ enabled: true, lat: 47.9, lng: 16.8 }));
    expect(result.current[0]).toMatchObject({ lat: 47.9, lng: 16.8 });
    expect(result.current[1]).toBe(true);
    act(() => updatePositionSimulation({ enabled: false }));
    expect(result.current).toBe(real);
  });
});
