'use client';

import ShareLocationIcon from '@mui/icons-material/ShareLocation';
import ShareLocationOutlinedIcon from '@mui/icons-material/ShareLocationOutlined';
import Box from '@mui/material/Box';
import Fab from '@mui/material/Fab';
import Tooltip from '@mui/material/Tooltip';
import useLiveLocationControl from './useLiveLocationControl';

export default function LiveLocationFab() {
  const { isSharing, isPending, toggle, dialogs } = useLiveLocationControl();

  const tooltipTitle = isSharing
    ? 'Standort wird geteilt — zum Beenden antippen'
    : isPending
      ? 'Position wird ermittelt …'
      : 'Eigenen Standort mit den anderen Einsatzkräften teilen';

  return (
    <>
      <Box
        sx={{
          position: 'absolute',
          bottom: 112,
          left: 16,
        }}
      >
        <Tooltip title={tooltipTitle}>
          <Fab
            color={isSharing ? 'primary' : 'default'}
            aria-label={
              isSharing
                ? 'Live-Standort teilen beenden'
                : 'Live-Standort teilen'
            }
            size="small"
            onClick={toggle}
            sx={{
              animation: isSharing
                ? 'liveLocPulse 2s ease-in-out infinite'
                : 'none',
              '@keyframes liveLocPulse': {
                '0%, 100%': {
                  boxShadow: '0 0 0 0 rgba(25, 118, 210, .55)',
                },
                '50%': {
                  boxShadow: '0 0 0 8px rgba(25, 118, 210, 0)',
                },
              },
            }}
          >
            {/* Kein LocationOn: die schlichte Kartennadel liest sich wie
                „meine Position". Die Sendewellen von ShareLocation zeigen,
                dass der Standort nach außen geht. */}
            {isSharing ? <ShareLocationIcon /> : <ShareLocationOutlinedIcon />}
          </Fab>
        </Tooltip>
      </Box>
      {dialogs}
    </>
  );
}
