'use client';

import { createContext, ReactNode, useContext, useMemo } from 'react';
import {
  BUILTIN_CREW_FUNKTIONEN,
  CrewFunktionDef,
  findCrewFunktion,
} from '../common/crewFunktionen';

export interface CrewFunktionen {
  /** Alle Funktionen der Gruppe in ihrer Reihenfolge, auch ausgeblendete. */
  all: readonly CrewFunktionDef[];
  /** Die Funktion zu einem gespeicherten Wert (siehe `findCrewFunktion`). */
  get: (id: string | undefined) => CrewFunktionDef;
  /**
   * Die Auswahl: alle nicht ausgeblendeten, dazu `current`, falls eine
   * Person schon eine ausgeblendete oder gelöschte Funktion trägt.
   */
  options: (current?: string) => CrewFunktionDef[];
}

/**
 * Die Funktionen der Besatzung des aktuellen Einsatzes. Gesetzt in der App
 * von `FirecallProvider` (Funktionen der Gruppe des Einsatzes), am Monitor
 * aus der Sitzung; ohne Provider die Vorgaben. Bewusst ohne Firebase, damit
 * Anzeigekomponenten leicht bleiben und je Seite nur ein Listener läuft.
 */
const CrewFunktionenContext = createContext<readonly CrewFunktionDef[]>(BUILTIN_CREW_FUNKTIONEN);

export function CrewFunktionenProvider({
  funktionen,
  children,
}: {
  funktionen: readonly CrewFunktionDef[] | undefined;
  children: ReactNode;
}) {
  return (
    <CrewFunktionenContext.Provider value={funktionen ?? BUILTIN_CREW_FUNKTIONEN}>
      {children}
    </CrewFunktionenContext.Provider>
  );
}

export default function useCrewFunktionen(): CrewFunktionen {
  const all = useContext(CrewFunktionenContext);
  return useMemo(
    () => ({
      all,
      get: (id) => findCrewFunktion(all, id),
      options: (current) => {
        const visible = all.filter((f) => !f.hidden || f.id === current);
        return current && !visible.some((f) => f.id === current)
          ? [...visible, findCrewFunktion(all, current)]
          : visible;
      },
    }),
    [all],
  );
}
