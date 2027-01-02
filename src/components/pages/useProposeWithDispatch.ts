'use client';

import { useCallback, useEffect, useRef } from 'react';

/**
 * The button „Vorschlag" (docs/einteilung-vorschlag.md, „Fahrzeuge laut
 * Ausrückeordnung"): first activates the vehicles of the dispatch order that
 * the people can staff and that are not active yet, and proposes as soon as
 * they have arrived. Nothing is dispatched on its own, e.g. on opening.
 */
export default function useProposeWithDispatch({
  crewVehicleNames,
  staffable,
  accompanying,
  activate,
  propose,
  onActivated,
}: {
  /** Active vehicles that take people. */
  crewVehicleNames: readonly string[];
  /** Missing vehicles the available people can staff (`planVehicles`). */
  staffable: readonly string[];
  /** Missing vehicles without a crew (trailers), only on the first dispatch. */
  accompanying: readonly string[];
  activate: (name: string) => void;
  propose: () => void;
  onActivated: (count: number) => void;
}) {
  // Vehicles the proposal still waits for after dispatching.
  const pending = useRef<readonly string[] | null>(null);

  const proposeOrDispatch = useCallback(() => {
    if (!staffable.length) {
      propose();
      return;
    }
    const names = crewVehicleNames.length ? staffable : [...staffable, ...accompanying];
    pending.current = staffable;
    names.forEach(activate);
    onActivated(names.length);
  }, [crewVehicleNames, staffable, accompanying, activate, onActivated, propose]);

  useEffect(() => {
    const waiting = pending.current;
    if (!waiting?.length) return;
    // Only once all are there; whoever removes one meanwhile assigns by hand.
    if (!waiting.every((name) => crewVehicleNames.includes(name))) return;
    pending.current = null;
    propose();
  }, [crewVehicleNames, propose]);

  return proposeOrDispatch;
}
