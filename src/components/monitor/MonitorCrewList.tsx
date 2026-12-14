import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Typography from '@mui/material/Typography';
import { CREW_FUNKTION_COLORS } from '../../common/crewFunktionColors';
import CrewQualificationChips from '../crew/CrewQualificationChips';
import { CrewAssignment, funktionAbkuerzung } from '../firebase/firestore';

/** Breite der Funktionsspalte; bei FM bleibt sie leer, damit Namen fluchten. */
const FUNKTION_WIDTH = '3.25rem';

/** Grün der Zusage im BlaulichtSMS-Dashboard, als Rand links an der Karte. */
const CONFIRMED_COLOR = '#088a08';

/**
 * Mannschaft eines Fahrzeugs auf dem Monitor, angelehnt an die Rückmeldungen
 * im BlaulichtSMS-Dashboard: je Person eine Karte mit farbigem Rand links,
 * Name und darunter die Qualifikationen aus BlaulichtSMS. Grün ist eine
 * Person aus der Alarmierung, grau ein Handeintrag.
 *
 * Vor dem Namen steht die Funktion. FM ist die Vorgabe und bekommt kein
 * Kennzeichen — so fallen GK, MA und ATS auf. Ihr Platz bleibt frei, damit
 * alle Namen auf einer Linie beginnen.
 *
 * Mehrspaltig und kompakt, weil bei einem größeren Einsatz 25 Personen auf
 * den Schirm müssen.
 */
export default function MonitorCrewList({ crew }: { crew: CrewAssignment[] }) {
  return (
    <Box
      sx={{
        display: 'grid',
        gap: 1,
        gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 17rem), 1fr))',
      }}
    >
      {crew.map((person) => (
        <Box
          key={person.id ?? person.recipientId}
          data-testid="crew-card"
          sx={{
            px: 1,
            py: 0.75,
            borderRadius: 2,
            border: 1,
            borderColor: 'divider',
            borderLeft: '8px solid',
            borderLeftColor: person.source === 'manual' ? 'text.disabled' : CONFIRMED_COLOR,
            bgcolor: 'background.paper',
            boxShadow: '0 4px 12px rgba(0, 0, 0, 0.08)',
            minWidth: 0,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Box sx={{ width: FUNKTION_WIDTH, flex: '0 0 auto' }}>
              {person.funktion === 'Feuerwehrmann' ? (
                <span data-testid="funktion-placeholder" />
              ) : (
                <Chip
                  size="small"
                  label={funktionAbkuerzung(person.funktion)}
                  sx={{
                    width: '100%',
                    borderRadius: 1,
                    ...CREW_FUNKTION_COLORS[person.funktion],
                  }}
                />
              )}
            </Box>
            {/* Umbrechen statt abschneiden: ein Name muss lesbar bleiben. */}
            <Typography sx={{ fontSize: '1.15em', fontWeight: 500, lineHeight: 1.3, minWidth: 0 }}>
              {person.name}
            </Typography>
          </Box>
          <CrewQualificationChips
            qualifications={person.qualifications}
            sx={{ mt: 0.5, pl: `calc(${FUNKTION_WIDTH} + 8px)` }}
          />
        </Box>
      ))}
    </Box>
  );
}
