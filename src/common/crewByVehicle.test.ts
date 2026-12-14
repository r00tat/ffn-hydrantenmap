import { describe, expect, it } from 'vitest';
import type { CrewAssignment } from '../components/firebase/firestore';
import { crewByVehicle } from './crewByVehicle';

function crew(
  name: string,
  vehicleId: string | null,
  funktion: CrewAssignment['funktion'] = 'Feuerwehrmann',
): CrewAssignment {
  return {
    id: name,
    recipientId: name,
    name,
    vehicleId,
    vehicleName: vehicleId ?? '',
    funktion,
  };
}

describe('crewByVehicle', () => {
  const vehicles = [
    { id: 'tlf', name: 'TLF' },
    { id: 'rlf', name: 'RLF' },
  ];

  it('ordnet die Mannschaft den Fahrzeugen zu, Führung zuerst', () => {
    const result = crewByVehicle(vehicles, [
      crew('Anna', 'tlf'),
      crew('Bert', 'tlf', 'Gruppenkommandant'),
      crew('Clara', 'tlf', 'Maschinist'),
      crew('Dora', null),
    ]);
    expect(result.vehicles[0].vehicle.name).toBe('TLF');
    expect(result.vehicles[0].crew.map((c) => c.name)).toEqual([
      'Bert',
      'Clara',
      'Anna',
    ]);
    expect(result.vehicles[1].crew).toEqual([]);
    expect(result.unassigned.map((c) => c.name)).toEqual(['Dora']);
  });

  it('zählt Zuordnungen zu einem entfernten Fahrzeug als frei', () => {
    const result = crewByVehicle(vehicles, [crew('Emil', 'weg')]);
    expect(result.unassigned.map((c) => c.name)).toEqual(['Emil']);
  });

  it('sortiert gleiche Funktion nach Name', () => {
    const result = crewByVehicle(vehicles, [
      crew('Zoe', null),
      crew('Ali', null),
    ]);
    expect(result.unassigned.map((c) => c.name)).toEqual(['Ali', 'Zoe']);
  });
});
