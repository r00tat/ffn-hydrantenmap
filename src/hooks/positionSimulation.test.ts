// @vitest-environment jsdom
import haversine from 'haversine-distance';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getPositionSimulation,
  movePosition,
  restorePositionSimulation,
  toGeolocation,
  updatePositionSimulation,
} from './positionSimulation';

const START = { lat: 47.95, lng: 16.85 };

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv('NEXT_PUBLIC_FIRESTORE_DB', 'ffndev');
});
afterEach(() => {
  updatePositionSimulation({ enabled: false });
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe('movePosition', () => {
  it.each([0, 90, 225])('covers the distance towards %i°', (heading) => {
    const end = movePosition(START, heading, 100);
    expect(haversine(START, end)).toBeGreaterThan(99);
    expect(haversine(START, end)).toBeLessThan(101);
  });

  it('goes east for 90°', () => {
    const end = movePosition(START, 90, 100);
    expect(end.lng).toBeGreaterThan(START.lng);
    expect(end.lat).toBeCloseTo(START.lat, 9);
  });
});

describe('position simulation', () => {
  it('moves with the chosen speed and stands still otherwise', () => {
    updatePositionSimulation({ enabled: true, ...START, speedKmh: 36 });
    vi.advanceTimersByTime(5_000);
    expect(getPositionSimulation()).toMatchObject(START);
    updatePositionSimulation({ moving: true, heading: 0 });
    vi.advanceTimersByTime(10_000);
    const distance = haversine(START, getPositionSimulation());
    expect(distance).toBeGreaterThan(98);
    expect(distance).toBeLessThan(102);
  });

  it('keeps reporting while standing still, like a receiver', () => {
    updatePositionSimulation({ enabled: true, ...START });
    const before = getPositionSimulation().timestamp;
    vi.advanceTimersByTime(3_000);
    expect(getPositionSimulation().timestamp).toBe(before + 3_000);
  });

  it('does not move while the marker is held', () => {
    updatePositionSimulation({ enabled: true, ...START, moving: true, held: true });
    vi.advanceTimersByTime(5_000);
    expect(getPositionSimulation()).toMatchObject(START);
  });

  it('forgets the position when it is switched off', () => {
    updatePositionSimulation({ enabled: true, ...START });
    expect(window.sessionStorage.getItem('positionSimulation')).not.toBeNull();
    updatePositionSimulation({ enabled: false });
    restorePositionSimulation();
    expect(getPositionSimulation().enabled).toBe(false);
  });

  it('continues at the remembered position', () => {
    window.sessionStorage.setItem('positionSimulation', JSON.stringify(START));
    restorePositionSimulation();
    expect(getPositionSimulation()).toMatchObject({ enabled: true, ...START });
  });

  it('is never on in production', () => {
    vi.stubEnv('NEXT_PUBLIC_FIRESTORE_DB', '');
    window.sessionStorage.setItem('positionSimulation', JSON.stringify(START));
    restorePositionSimulation();
    updatePositionSimulation({ enabled: true, ...START });
    expect(getPositionSimulation().enabled).toBe(false);
  });

  it('reports in the shape of the browser', () => {
    updatePositionSimulation({ enabled: true, ...START, accuracy: 12 });
    const { position, location } = toGeolocation(getPositionSimulation());
    expect(position).toMatchObject(START);
    expect(location.coords).toMatchObject({ latitude: START.lat, accuracy: 12 });
  });
});
