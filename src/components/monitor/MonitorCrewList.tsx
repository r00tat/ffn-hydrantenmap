import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { CREW_FUNKTION_COLORS } from '../../common/crewFunktionColors';
import CrewQualificationChips from '../crew/CrewQualificationChips';
import { CrewAssignment, funktionAbkuerzung } from '../firebase/firestore';

/** Breite der Funktionsspalte; bei FM bleibt sie leer, damit Namen fluchten. */
const FUNKTION_WIDTH = '3.5rem';

/**
 * Mannschaft eines Fahrzeugs auf dem Monitor: je Person eine Zeile mit
 * Funktion, Name und den Qualifikationen aus BlaulichtSMS. FM ist die
 * Vorgabe und bekommt kein Kennzeichen — so fallen GK, MA und ATS auf. Ihr
 * Platz bleibt frei, damit alle Namen auf einer Linie beginnen.
 * Kompakt, weil bei einem größeren Einsatz 25 Personen auf den Schirm müssen.
 */
export default function MonitorCrewList({ crew }: { crew: CrewAssignment[] }) {
  return (
    <Stack spacing={0.25}>
      {crew.map((person) => (
        <Stack
          key={person.id ?? person.recipientId}
          direction="row"
          spacing={1}
          sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 0.25 }}
        >
          <Box sx={{ width: FUNKTION_WIDTH, flex: '0 0 auto' }}>
            {person.funktion === 'Feuerwehrmann' ? (
              <span data-testid="funktion-placeholder" />
            ) : (
              <Chip
                size="small"
                label={funktionAbkuerzung(person.funktion)}
                sx={{
                  width: '100%',
                  fontWeight: 700,
                  ...CREW_FUNKTION_COLORS[person.funktion],
                }}
              />
            )}
          </Box>
          <Typography sx={{ fontWeight: 600 }}>{person.name}</Typography>
          <CrewQualificationChips qualifications={person.qualifications} />
        </Stack>
      ))}
    </Stack>
  );
}
