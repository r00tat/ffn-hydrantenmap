'use client';

import React, { createContext, useContext, useEffect, useMemo } from 'react';
import { defaultPosition } from '../../hooks/constants';
import {
  restorePositionSimulation,
  toGeolocation,
  usePositionSimulation,
} from '../../hooks/positionSimulation';
import usePosition, { PositionInfo } from '../../hooks/usePosition';

export const PositionContext = createContext<PositionInfo>([
  defaultPosition,
  false,
  undefined,
  () => {},
  false,
]);

export function PositionProvider({ children }: { children: React.ReactNode }) {
  const real = usePosition();
  const simulation = usePositionSimulation();
  useEffect(() => restorePositionSimulation(), []);
  // Replaced here, in one place, so that everything using the position follows:
  // map, recording, live location, distances.
  const simulated = useMemo<PositionInfo | null>(() => {
    if (!simulation.enabled) return null;
    const { position, location } = toGeolocation(simulation);
    return [position, true, location, () => {}, false];
  }, [simulation]);
  return (
    <PositionContext.Provider value={simulated ?? real}>
      {children}
    </PositionContext.Provider>
  );
}

export default PositionProvider;

export const usePositionContext = (): PositionInfo => {
  const ctx = useContext(PositionContext);
  if (!ctx) {
    throw new Error('usePositionContext must be used within a PositionProvider');
  }
  return ctx;
};
