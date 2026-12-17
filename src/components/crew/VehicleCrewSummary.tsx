'use client';

import PersonIcon from '@mui/icons-material/Person';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import Box from '@mui/material/Box';
import { crewFunktionChipSx } from '../../common/crewFunktionen';
import type { ReplacedBy } from '../../common/crewProposal/crewDisplay';
import useCrewFunktionen from '../../hooks/useCrewFunktionen';
import type { CrewAssignment } from '../firebase/firestore';

/** Funktionen, deren Besetzung am Fahrzeug klein angezeigt wird. */
const SUMMARY_FUNKTIONEN = ['Gruppenkommandant', 'Maschinist', 'Atemschutzträger'];
/** Zusätzlich angezeigt, aber nur wenn besetzt — fehlend wäre sie Lärm. */
const SUMMARY_IF_PRESENT = ['Einsatzleiter'];

/**
 * Welche Funktionen am Fahrzeug klein erscheinen und wie oft sie besetzt sind.
 * Ersetzt laut Regel eine Funktion eine andere (EL statt GK, `replaces`) und
 * ist sie am Fahrzeug, fehlt die ersetzte nicht, sondern entfällt.
 */
function vehicleSummaryEntries(
  crew: Pick<CrewAssignment, 'funktion'>[],
  replacedBy: ReplacedBy,
): { id: string; count: number }[] {
  const count = (id: string) => crew.filter((c) => c.funktion === id).length;
  const extra = [...new Set([...SUMMARY_IF_PRESENT, ...Object.values(replacedBy).flat()])].filter(
    (id) => !SUMMARY_FUNKTIONEN.includes(id) && count(id) > 0,
  );
  const base = SUMMARY_FUNKTIONEN.filter(
    (id) => count(id) > 0 || !(replacedBy[id] ?? []).some((sub) => count(sub) > 0),
  );
  return [...extra, ...base].map((id) => ({ id, count: count(id) }));
}

/**
 * Unter dem Fahrzeugnamen: Zahl der eingeteilten Personen und klein, ob GK,
 * MA und ATS besetzt sind — besetzt in ihren Farben, fehlend blass. Ein EL
 * steht dabei, wenn er am Fahrzeug ist, und ersetzt laut Regel den GK.
 *
 * Groß (`large`, relativ zur Schrift der Überschrift) steht sie in der
 * Fahrzeugansicht der Einteilung und am Monitor; ohne `replacedBy` (Gruppe
 * „ohne Fahrzeug", Anhänger) nur die Zahl.
 */
export default function VehicleCrewSummary({
  testId,
  crew,
  seats,
  replacedBy,
  hidden,
  large = false,
}: {
  testId?: string;
  crew: CrewAssignment[];
  seats?: number;
  replacedBy?: ReplacedBy;
  hidden?: boolean;
  large?: boolean;
}) {
  const funktionen = useCrewFunktionen();
  const overfilled = seats !== undefined && crew.length > seats;
  return (
    <Box
      component="span"
      data-testid={testId}
      data-overfilled={overfilled}
      aria-hidden={hidden}
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 0.5,
        mt: large ? 0 : 0.5,
        flexWrap: 'wrap',
      }}
    >
      {overfilled ? (
        <WarningAmberIcon sx={{ fontSize: large ? '1em' : '1rem' }} />
      ) : (
        <PersonIcon sx={{ fontSize: large ? '1em' : '1rem' }} />
      )}
      <Box component="span" sx={{ fontWeight: 700, mr: 0.5 }}>
        <span data-testid="vehicle-crew-count">{crew.length}</span>
        {seats !== undefined && <span data-testid="vehicle-seats">/{seats}</span>}
      </Box>
      {(replacedBy ? vehicleSummaryEntries(crew, replacedBy) : []).map(({ id, count }) => {
        const def = funktionen.get(id);
        const present = count > 0;
        return (
          <Box
            key={id}
            component="span"
            data-present={present}
            sx={{
              px: large ? 0.75 : 0.5,
              borderRadius: 0.5,
              fontSize: large ? '0.7em' : '0.7rem',
              lineHeight: 1.6,
              fontWeight: 700,
              ...(present
                ? { bgcolor: 'background.paper', color: 'text.primary', ...crewFunktionChipSx(def) }
                : { border: '1px dashed currentColor', opacity: 0.45 }),
            }}
          >
            {count > 1 ? `${count}× ${def.shortForm}` : def.shortForm}
          </Box>
        );
      })}
    </Box>
  );
}
