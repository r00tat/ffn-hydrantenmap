import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { DEFAULT_CREW_FUNKTION } from '../../common/crewFunktionen';
import CrewFunktionChip from '../crew/CrewFunktionChip';
import CrewQualificationChips from '../crew/CrewQualificationChips';
import { CrewAssignment } from '../firebase/firestore';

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
 *
 * Mit `showFunktion={false}` entfällt die Spalte ganz (Schalter am
 * Monitor-Link); die Namen rücken dann nach links.
 */
export default function MonitorCrewList({
  crew,
  showFunktion = true,
}: {
  crew: CrewAssignment[];
  showFunktion?: boolean;
}) {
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
            {showFunktion && (
              <Box sx={{ width: FUNKTION_WIDTH, flex: '0 0 auto' }}>
                {(person.funktion || DEFAULT_CREW_FUNKTION) === DEFAULT_CREW_FUNKTION ? (
                  <span data-testid="funktion-placeholder" />
                ) : (
                  <CrewFunktionChip funktion={person.funktion} sx={{ width: '100%' }} />
                )}
              </Box>
            )}
            {/* Umbrechen statt abschneiden: ein Name muss lesbar bleiben. */}
            <Typography sx={{ fontSize: '1.15em', fontWeight: 500, lineHeight: 1.3, minWidth: 0 }}>
              {person.name}
            </Typography>
          </Box>
          <CrewQualificationChips
            qualifications={person.qualifications}
            sx={{ mt: 0.5, pl: showFunktion ? `calc(${FUNKTION_WIDTH} + 8px)` : 0 }}
          />
        </Box>
      ))}
    </Box>
  );
}
