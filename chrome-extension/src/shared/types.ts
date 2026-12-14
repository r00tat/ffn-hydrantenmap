// Re-export Firestore types from main app.
// These are pure type definitions with no runtime dependencies on Next.js.
export type {
  Firecall,
  FirecallItem,
  Diary,
  CrewAssignment,
} from '../../../src/components/firebase/firestore';

// Re-export collection constants
export {
  FIRECALL_COLLECTION_ID,
  FIRECALL_ITEMS_COLLECTION_ID,
  FIRECALL_CREW_COLLECTION_ID,
} from '../../../src/components/firebase/firestore';

// Kürzel der Funktion in der Besatzung. Die Erweiterung liest die Funktionen
// der Gruppe (groupConfig/crewFunktionen) nicht und kennt daher nur die
// Grundfunktionen; eigene Funktionen fallen auf die Rückfallform von
// `findCrewFunktion` zurück.
import {
  BUILTIN_CREW_FUNKTIONEN,
  findCrewFunktion,
} from '../../../src/common/crewFunktionen';

export function funktionAbkuerzung(funktion: string | undefined): string {
  return findCrewFunktion(BUILTIN_CREW_FUNKTIONEN, funktion).shortForm;
}

// Re-export the group/Fahrtenbuch collection constants and the pure
// Kilometer-Auflösung the SYBOS transfer uses. Beides ist frei von Next.js und
// Firestore-SDK — die Rechnung gehört in die App (dort steht sie unter Test),
// der Service Worker holt nur die Daten dazu.
export { GROUP_COLLECTION_ID } from '../../../src/components/firebase/firestore';

export {
  FAHRTENBUCH_COLLECTION_ID,
  FAHRTENBUCH_VEHICLE_COLLECTION_ID,
} from '../../../src/common/fahrtenbuch';

export type {
  FahrtenbuchEntry,
  FahrtenbuchVehicle,
} from '../../../src/common/fahrtenbuch';

export { resolveEinsatzVehicleKilometers } from '../../../src/common/fahrtenbuchEinsatzKm';

export type {
  EinsatzKmMissing,
  EinsatzVehicleKm,
} from '../../../src/common/fahrtenbuchEinsatzKm';

// Geräte des Einsatzes für den Übertrag nach SYBOS — eine Zeile je Artikel,
// über die Sybos-ID. Die Zusammenfassung rechnet die App.
export { resolveEinsatzGeraeteForSybos } from '../../../src/common/geraetSybosTransfer';

export type { SybosGeraetLine } from '../../../src/common/geraetSybosTransfer';

export {
  GERAET_COLLECTION,
  GERAET_EINSATZ_COLLECTION,
} from '../../../src/common/geraet';

export type { Geraet, GeraetEinsatz } from '../../../src/common/geraet';
