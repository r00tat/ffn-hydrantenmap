/**
 * Fahrzeuge für die Einteilung am Tablet: der Fahrzeugkatalog der Gruppe zum
 * Aktivieren, ergänzt um die Fahrzeuge, die schon im Einsatz sind.
 */
export interface DispatchVehicle<V> {
  name: string;
  /** Im Einsatz angelegt — dann steht hier das Element. */
  active: boolean;
  vehicle?: V;
  /** Aus dem Katalog; sonst ein eigenes oder fremdes Fahrzeug des Einsatzes. */
  inCatalogue: boolean;
}

/**
 * Katalog in seiner Reihenfolge, je Name das erste Einsatzfahrzeug dazu. Ein
 * zweites Fahrzeug gleichen Namens und Fahrzeuge außerhalb des Katalogs
 * (Nachbarwehr, von Hand angelegt) hängen hinten an — einteilen lässt sich
 * auf jedes.
 */
export function dispatchVehicles<V extends { id?: string; name: string }>(
  catalogue: { name: string }[],
  firecallVehicles: V[],
): DispatchVehicle<V>[] {
  const used = new Set<V>();
  const result: DispatchVehicle<V>[] = catalogue.map(({ name }) => {
    const vehicle = firecallVehicles.find((v) => v.name === name && !used.has(v));
    if (vehicle) used.add(vehicle);
    return { name, active: !!vehicle, vehicle, inCatalogue: true };
  });
  for (const vehicle of firecallVehicles) {
    if (used.has(vehicle)) continue;
    result.push({ name: vehicle.name, active: true, vehicle, inCatalogue: false });
  }
  return result;
}
