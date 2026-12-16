'use client';

import { useCallback, useEffect, useRef } from 'react';
import type { DispatchOrder } from '../../common/crewProposal/dispatchOrder';

/**
 * Der Knopf „Vorschlag" (docs/einteilung-vorschlag.md, „Fahrzeuge laut
 * Ausrückeordnung"): Ist noch kein Fahrzeug aktiv, das Personen aufnimmt,
 * hätte der Vorschlag keinen Platz. Dann aktiviert er erst die Fahrzeuge der
 * gewählten Ausrückeordnung und schlägt vor, sobald sie da sind. Von selbst,
 * etwa beim Öffnen der Seite, rückt nichts aus.
 */
export default function useProposeWithDispatch({
  crewVehicleNames,
  order,
  takesCrew,
  personCount,
  activate,
  propose,
  onActivated,
}: {
  /** Aktive Fahrzeuge, die Personen aufnehmen. */
  crewVehicleNames: readonly string[];
  order: DispatchOrder | undefined;
  /** Nimmt das Fahrzeug Personen auf? Nur auf diese wartet der Vorschlag. */
  takesCrew: (name: string) => boolean;
  personCount: number;
  activate: (name: string) => void;
  propose: () => void;
  onActivated: (order: DispatchOrder) => void;
}) {
  // Fahrzeuge, auf die der Vorschlag nach dem Ausrücken noch wartet.
  const pending = useRef<string[] | null>(null);

  const proposeOrDispatch = useCallback(() => {
    if (crewVehicleNames.length > 0 || !order?.vehicles.length) {
      propose();
      return;
    }
    const waiting = order.vehicles.filter(takesCrew);
    order.vehicles.forEach(activate);
    onActivated(order);
    // Ohne Zusage gibt es nichts einzuteilen; spätere Zusagen teilt der
    // nächste Druck ein, nicht eine Automatik im Hintergrund.
    if (personCount === 0) return;
    // Nimmt keines Personen auf, gibt es nichts abzuwarten.
    if (!waiting.length) {
      propose();
      return;
    }
    pending.current = waiting;
  }, [crewVehicleNames, order, takesCrew, personCount, activate, onActivated, propose]);

  useEffect(() => {
    const waiting = pending.current;
    if (!waiting?.length) return;
    // Erst wenn alle da sind; wer inzwischen eines herausnimmt, teilt selbst ein.
    if (!waiting.every((name) => crewVehicleNames.includes(name))) return;
    pending.current = null;
    propose();
  }, [crewVehicleNames, propose]);

  return proposeOrDispatch;
}
