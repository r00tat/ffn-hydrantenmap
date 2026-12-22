import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutlineOutlined';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import type { SxProps, Theme } from '@mui/material/styles';
import { useFormatter, useTranslations } from 'next-intl';
import type { CrewAssignment } from '../firebase/firestore';

function ArrivalText({ time }: { time: number }) {
  const t = useTranslations('crew');
  const format = useFormatter();
  return (
    <Typography
      component="span"
      data-testid="crew-arrival"
      sx={{ ml: 'auto', flex: '0 0 auto', whiteSpace: 'nowrap', fontWeight: 500 }}
    >
      {t('arrival', {
        time: format.dateTime(new Date(time), { hour: '2-digit', minute: '2-digit' }),
      })}
    </Typography>
  );
}

/**
 * Expected arrival from the BlaulichtSMS confirmation, at the right end of the
 * name row. As a clock time, because "in 5 minutes" would soon be wrong.
 */
export function CrewArrival({ person }: { person: Pick<CrewAssignment, 'estimatedArrival'> }) {
  const time = person.estimatedArrival ? Date.parse(person.estimatedArrival) : NaN;
  return Number.isFinite(time) ? <ArrivalText time={time} /> : null;
}

/** Free text from the BlaulichtSMS confirmation, wrapped rather than cut off. */
export function CrewMessage({
  person,
  sx,
}: {
  person: Pick<CrewAssignment, 'participationMessage'>;
  sx?: SxProps<Theme>;
}) {
  if (!person.participationMessage) return null;
  return (
    <Box
      data-testid="crew-message"
      sx={[
        { display: 'flex', alignItems: 'flex-start', gap: 0.5, minWidth: 0 },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      <ChatBubbleOutlineIcon color="action" sx={{ fontSize: '1.1em', mt: '0.2em' }} />
      <Typography
        component="span"
        sx={{ fontSize: '1em', lineHeight: 1.4, minWidth: 0, overflowWrap: 'anywhere' }}
      >
        {person.participationMessage}
      </Typography>
    </Box>
  );
}
