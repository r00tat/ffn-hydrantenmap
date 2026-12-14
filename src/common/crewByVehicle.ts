import type {
  CrewAssignment,
  CrewFunktion,
} from '../components/firebase/firestore';

/** Reihenfolge in der Anzeige: Führung oben, Mannschaft unten. */
const FUNKTION_RANK: Record<CrewFunktion, number> = {
  Einsatzleiter: 0,
  Zugskommandant: 1,
  Gruppenkommandant: 2,
  Maschinist: 3,
  Atemschutzträger: 4,
  Feuerwehrmann: 5,
};

export interface VehicleRef {
  id?: string;
  name: string;
}

export interface VehicleCrew<V extends VehicleRef> {
  vehicle: V;
  crew: CrewAssignment[];
}

export interface CrewByVehicle<V extends VehicleRef> {
  vehicles: VehicleCrew<V>[];
  /** Ohne Fahrzeug, oder an einem Fahrzeug, das nicht mehr im Einsatz ist. */
  unassigned: CrewAssignment[];
}

export function compareCrew(a: CrewAssignment, b: CrewAssignment): number {
  return (
    (FUNKTION_RANK[a.funktion] ?? 99) - (FUNKTION_RANK[b.funktion] ?? 99) ||
    a.name.localeCompare(b.name, 'de')
  );
}

/**
 * Die Mannschaft je Fahrzeug, in der Reihenfolge der übergebenen Fahrzeuge.
 * Fahrzeuge ohne Besatzung bleiben stehen — auf Tablet und Monitor zeigt das,
 * welches Fahrzeug noch besetzt werden muss.
 */
export function crewByVehicle<V extends VehicleRef>(
  vehicles: V[],
  assignments: CrewAssignment[],
): CrewByVehicle<V> {
  const byId = new Map<string, CrewAssignment[]>();
  for (const vehicle of vehicles) {
    if (vehicle.id) byId.set(vehicle.id, []);
  }
  const unassigned: CrewAssignment[] = [];
  for (const assignment of assignments) {
    const list = assignment.vehicleId ? byId.get(assignment.vehicleId) : undefined;
    if (list) list.push(assignment);
    else unassigned.push(assignment);
  }
  return {
    vehicles: vehicles
      .filter((vehicle) => vehicle.id)
      .map((vehicle) => ({
        vehicle,
        crew: [...(byId.get(vehicle.id!) ?? [])].sort(compareCrew),
      })),
    unassigned: unassigned.sort(compareCrew),
  };
}
