'use client';

import { useCallback, useEffect, useRef } from 'react';
import type { DispatchOrder } from '../../common/crewProposal/dispatchOrder';

/** Merker je Einsatz im localStorage: hier schon einmal automatisch ausgerückt. */
export function autoDispatchKey(firecallId: string): string {
  return `einteilung.autoDispatch.${firecallId}`;
}

function alreadyDone(firecallId: string): boolean {
  try {
    return localStorage.getItem(autoDispatchKey(firecallId)) !== null;
  } catch {
    return true; // Ohne Speicher lieber nichts automatisch tun.
  }
}

function markDone(firecallId: string) {
  try {
    localStorage.setItem(autoDispatchKey(firecallId), new Date().toISOString());
  } catch {
    // Ohne Speicher bleibt es beim Merker im Speicher der Seite.
  }
}

/**
 * Automatisch ausrücken (docs/einteilung-vorschlag.md, „Automatisch
 * ausrücken"): Ist noch kein Fahrzeug aktiv, das Personen aufnimmt, aktiviert
 * die Einteilung die Fahrzeuge der gewählten Ausrückeordnung — einmal je
 * Einsatz und Gerät. Sind sie da und hat jemand zugesagt, läuft der Vorschlag
 * einmal von selbst. Gibt die Aktion des Knopfs „Vorschlag" zurück, die bei
 * Bedarf ebenso erst ausrückt.
 */
export default function useAutoDispatch({
  firecallId,
  enabled,
  ready,
  crewVehicleNames,
  order,
  takesCrew,
  personCount,
  activate,
  propose,
  onActivated,
}: {
  firecallId: string;
  /** Schreibrecht und Einteilungsregeln vorhanden. */
  enabled: boolean;
  /** Regeln, Alarm und Fahrzeuge sind geladen und vom Server bestätigt. */
  ready: boolean;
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
  // Fahrzeuge, auf die der automatische Vorschlag noch wartet.
  const pending = useRef<string[] | null>(null);
  const done = useRef(false);

  useEffect(() => {
    if (done.current || !enabled || !ready || !order?.vehicles.length) return;
    if (crewVehicleNames.length > 0 || alreadyDone(firecallId)) {
      done.current = true;
      return;
    }
    done.current = true;
    markDone(firecallId);
    pending.current = order.vehicles.filter(takesCrew);
    order.vehicles.forEach(activate);
    onActivated(order);
  }, [enabled, ready, order, crewVehicleNames, firecallId, takesCrew, activate, onActivated]);

  // Der Knopf „Vorschlag": Ohne aktives Fahrzeug, das Personen aufnimmt, hätte
  // der Vorschlag keinen Platz. Dann erst die Ausrückeordnung aktivieren und
  // vorschlagen, sobald die Fahrzeuge da sind — auch wenn das automatische
  // Ausrücken auf diesem Gerät schon gelaufen ist.
  const proposeOrDispatch = useCallback(() => {
    if (crewVehicleNames.length > 0 || !order?.vehicles.length) {
      propose();
      return;
    }
    done.current = true;
    markDone(firecallId);
    const waiting = order.vehicles.filter(takesCrew);
    // Nimmt keines Personen auf, gibt es nichts abzuwarten.
    pending.current = waiting.length ? waiting : null;
    order.vehicles.forEach(activate);
    onActivated(order);
    if (!waiting.length) propose();
  }, [crewVehicleNames, order, firecallId, takesCrew, activate, onActivated, propose]);

  useEffect(() => {
    const waiting = pending.current;
    if (!waiting?.length || personCount === 0) return;
    // Erst wenn alle da sind; wer inzwischen eines herausnimmt, teilt selbst ein.
    if (!waiting.every((name) => crewVehicleNames.includes(name))) return;
    pending.current = null;
    propose();
  }, [crewVehicleNames, personCount, propose]);

  return proposeOrDispatch;
}
