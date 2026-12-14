import type { CrewFunktion } from '../components/firebase/firestore';

/**
 * Farben der Funktionen in der Mannschaft — Vorgabe der Feuerwehr: GK grün,
 * MA blau, ATS gelb. FM bekommt kein Kennzeichen; ZK und EL bleiben in der
 * Standardfarbe. Gemeinsam für Monitor und Einteilung, damit eine Funktion
 * überall gleich aussieht.
 */
export const CREW_FUNKTION_COLORS: Partial<
  Record<CrewFunktion, { backgroundColor: string; color: string }>
> = {
  Gruppenkommandant: { backgroundColor: '#2e7d32', color: '#ffffff' },
  Maschinist: { backgroundColor: '#1565c0', color: '#ffffff' },
  Atemschutzträger: { backgroundColor: '#f9a825', color: '#000000' },
};
