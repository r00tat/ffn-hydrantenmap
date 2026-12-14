import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';

/**
 * Kachel des Monitors, angelehnt an die Kacheln im BlaulichtSMS-Dashboard:
 * abgerundet, mit Schatten, der Titel in normaler Schrift über einer
 * Trennlinie. Der Inhalt scrollt, wenn er nicht in die Kachel passt.
 */
export default function MonitorPanel({
  title,
  action,
  children,
}: {
  title: string;
  /** Rechts im Titel, etwa die Zahl der Personen. */
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Box
      component="section"
      sx={{
        display: 'flex',
        flexDirection: 'column',
        minWidth: 0,
        minHeight: 0,
        overflow: 'hidden',
        borderRadius: 4,
        bgcolor: 'background.paper',
        boxShadow: '0 10px 30px rgba(0, 0, 0, 0.2)',
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'baseline',
          gap: 2,
          px: 2,
          py: 1,
          borderBottom: 1,
          borderColor: 'divider',
        }}
      >
        <Typography component="h2" sx={{ fontSize: '1.4em', flex: 1 }}>
          {title}
        </Typography>
        {action && <Typography color="text.secondary">{action}</Typography>}
      </Box>
      <Box sx={{ p: 2, overflow: 'auto', minHeight: 0, flex: 1 }}>{children}</Box>
    </Box>
  );
}
