import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import type { SxProps, Theme } from '@mui/material/styles';
import type { CrewQualification } from '../firebase/firestore';

/**
 * Die Qualifikationen einer Person aus BlaulichtSMS (BOT, RLF, TLF …) in den
 * Farben, die dort gepflegt sind — so erkennt man sie auf einen Blick wie im
 * BlaulichtSMS-Dashboard. Der volle Name steht im Titel.
 */
export default function CrewQualificationChips({
  qualifications,
  size = 'small',
  sx,
}: {
  qualifications: readonly CrewQualification[] | undefined;
  size?: 'small' | 'medium';
  sx?: SxProps<Theme>;
}) {
  if (!qualifications?.length) return null;
  return (
    <Stack
      direction="row"
      sx={[
        { flexWrap: 'wrap', gap: 0.5, alignItems: 'center' },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {qualifications.map((q) => (
        <Chip
          key={q.id}
          size={size}
          label={q.shortForm}
          title={q.name}
          // Eckig und ohne Fettdruck wie die Kennzeichen im
          // BlaulichtSMS-Dashboard; die Farbe trägt die Information.
          sx={{
            backgroundColor: q.backgroundColor,
            color: q.color,
            borderRadius: 1,
          }}
        />
      ))}
    </Stack>
  );
}
