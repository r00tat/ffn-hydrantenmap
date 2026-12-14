import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import CrewQualificationChips from '../crew/CrewQualificationChips';
import { CrewAssignment, funktionAbkuerzung } from '../firebase/firestore';

/**
 * Mannschaft eines Fahrzeugs auf dem Monitor: je Person eine Zeile mit
 * Funktion, Name und den Qualifikationen aus BlaulichtSMS. FM ist die
 * Vorgabe und bekommt kein Kennzeichen — so fallen GK, MA und ATS auf.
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
          {person.funktion !== 'Feuerwehrmann' && (
            <Chip
              size="small"
              color="primary"
              label={funktionAbkuerzung(person.funktion)}
              sx={{ fontWeight: 700 }}
            />
          )}
          <Typography sx={{ fontWeight: 600 }}>{person.name}</Typography>
          <CrewQualificationChips qualifications={person.qualifications} />
        </Stack>
      ))}
    </Stack>
  );
}
