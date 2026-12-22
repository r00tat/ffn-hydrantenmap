import { useSyncExternalStore } from 'react';
import { GeoPositionObject } from '../common/geo';
import { isSimulationAvailable } from '../common/simulation';
import { defaultPosition } from './constants';

const STORAGE_KEY = 'positionSimulation';
/** A real receiver reports about once per second, even when standing still. */
const TICK_MS = 1_000;
const METERS_PER_DEGREE = 111_320;

export interface PositionSimulation {
  enabled: boolean;
  lat: number;
  lng: number;
  /** Degrees clockwise from north. */
  heading: number;
  speedKmh: number;
  moving: boolean;
  /** While the marker is being dragged nothing may move it. */
  held: boolean;
  accuracy: number;
  timestamp: number;
}

const INITIAL: PositionSimulation = {
  enabled: false,
  lat: defaultPosition.lat,
  lng: defaultPosition.lng,
  heading: 0,
  speedKmh: 5,
  moving: false,
  held: false,
  accuracy: 5,
  timestamp: 0,
};

let state = INITIAL;
let ticker: ReturnType<typeof setInterval> | undefined;
const listeners = new Set<() => void>();

export const getPositionSimulation = (): PositionSimulation => state;

/** Flat-earth step, exact enough for the few meters between two ticks. */
export function movePosition(
  { lat, lng }: { lat: number; lng: number },
  heading: number,
  meters: number,
): { lat: number; lng: number } {
  const rad = (heading * Math.PI) / 180;
  return {
    lat: lat + (meters * Math.cos(rad)) / METERS_PER_DEGREE,
    lng:
      lng +
      (meters * Math.sin(rad)) /
        (METERS_PER_DEGREE * Math.cos((lat * Math.PI) / 180)),
  };
}

function tick(): void {
  if (state.held) return;
  const meters = (state.speedKmh / 3.6) * (TICK_MS / 1000);
  updatePositionSimulation(
    state.moving ? movePosition(state, state.heading, meters) : {},
  );
}

export function updatePositionSimulation(
  patch: Partial<PositionSimulation>,
): void {
  const enabled = (patch.enabled ?? state.enabled) && isSimulationAvailable();
  state = { ...state, ...patch, enabled, timestamp: Date.now() };
  if (!enabled) state = { ...state, moving: false, held: false };
  if (enabled && ticker === undefined) {
    ticker = setInterval(tick, TICK_MS);
  } else if (!enabled) {
    clearInterval(ticker);
    ticker = undefined;
  }
  try {
    const { lat, lng } = state;
    if (enabled) {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ lat, lng }));
    } else {
      window.sessionStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Storage blocked: the simulation then ends with a reload.
  }
  listeners.forEach((l) => l());
}

/** Continues after a reload at the last simulated position of this tab. */
export function restorePositionSimulation(): void {
  if (state.enabled || !isSimulationAvailable()) return;
  try {
    const saved = JSON.parse(
      window.sessionStorage.getItem(STORAGE_KEY) ?? 'null',
    ) as { lat: unknown; lng: unknown } | null;
    if (typeof saved?.lat !== 'number' || typeof saved.lng !== 'number') return;
    updatePositionSimulation({ enabled: true, lat: saved.lat, lng: saved.lng });
  } catch {
    // Storage blocked or unreadable: stays off.
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function usePositionSimulation(): PositionSimulation {
  return useSyncExternalStore(subscribe, getPositionSimulation, () => INITIAL);
}

/** In the shape the browser reports a position. */
export function toGeolocation(sim: PositionSimulation): {
  position: GeoPositionObject;
  location: GeolocationPosition;
} {
  const coords = {
    latitude: sim.lat,
    longitude: sim.lng,
    accuracy: sim.accuracy,
    altitude: null,
    altitudeAccuracy: null,
    heading: sim.moving ? sim.heading : null,
    speed: sim.moving ? sim.speedKmh / 3.6 : 0,
  };
  return {
    position: { lat: sim.lat, lng: sim.lng, alt: 0 },
    location: {
      timestamp: sim.timestamp,
      coords: { ...coords, toJSON: () => coords },
      toJSON: () => ({ timestamp: sim.timestamp, coords }),
    },
  };
}
