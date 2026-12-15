import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import type { SxProps, Theme } from '@mui/material/styles';
import type { QualificationCount } from '../../common/crewQualificationCounts';

/**
 * Funktionsübersicht der Mannschaft: je Qualifikation ein Chip in den Farben
 * aus BlaulichtSMS mit der Anzahl daneben („ATS 6"), wie die Übersicht im
 * BlaulichtSMS-Dashboard. Der volle Name steht im Titel.
 */
export default function CrewQualificationSummary({
  counts,
  label,
  sx,
}: {
  counts: readonly QualificationCount[];
  /** Name der Gruppe für Screenreader, etwa „Funktionen". */
  label: string;
  sx?: SxProps<Theme>;
}) {
  if (counts.length === 0) return null;
  return (
    <Stack
      role="list"
      aria-label={label}
      direction="row"
      sx={[
        { flexWrap: 'wrap', gap: 0.75, alignItems: 'center' },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {counts.map(({ qualification: q, count }) => (
        <Chip
          key={q.shortForm}
          role="listitem"
          title={`${q.name}: ${count}`}
          label={
            <>
              {q.shortForm}{' '}
              <Box component="span" sx={{ fontWeight: 700 }}>
                {count}
              </Box>
            </>
          }
          sx={{
            backgroundColor: q.backgroundColor,
            color: q.color,
            borderRadius: 1,
            fontSize: '1.05em',
          }}
        />
      ))}
    </Stack>
  );
}
