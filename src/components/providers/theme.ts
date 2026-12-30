import { createTheme } from '@mui/material/styles';

/** Blau des Logos, Hauptfarbe der App. */
export const BRAND_PRIMARY = '#1976d2';

/**
 * Rot des Logos (Flamme, Schild). Nur als Markenakzent verwendet — etwa als
 * Unterkante der Kopfleiste —, nicht als `secondary`: Rot bleibt in der
 * Oberfläche den Fehlern und Warnungen vorbehalten (Atemschutzüberwachung,
 * Löschen, Fehlermeldungen), die sonst zwischen gewöhnlichen Aktionen
 * untergingen.
 */
export const BRAND_ACCENT = '#d32f2f';

export const appTheme = createTheme({
  palette: {
    primary: { main: BRAND_PRIMARY },
    // Neutraler Zweitakzent: Registrieren im Login, „Zurück zu live" im
    // Verlauf, Hervorhebungen und Reihen in den Fahrtenbuch-Diagrammen, die
    // korrigierte Linie im Dosisleistungs-Nomogramm.
    secondary: { main: '#455a64' },
    error: { main: BRAND_ACCENT },
  },
  components: {
    // Reiter laufen am Handy oft über die Breite (Ausrückeordnung,
    // Einteilungsregeln, Rang …). Ohne `scrollable` quetscht MUI sie
    // zusammen oder schneidet sie ab; so lassen sie sich wischen, und die
    // Pfeile erscheinen auch am Touchgerät, sobald nicht alles passt. Eine
    // Seite kann das mit `variant="fullWidth"` weiterhin überschreiben.
    MuiTabs: {
      defaultProps: {
        variant: 'scrollable',
        scrollButtons: 'auto',
        allowScrollButtonsMobile: true,
      },
    },
    // One look for all tables (docs/tabellen.md): the row under the pointer
    // lights up, headings stand out, long words wrap instead of widening the
    // table. A row without an entry behind it switches off with `hover={false}`.
    MuiTableRow: {
      defaultProps: { hover: true },
      styleOverrides: {
        head: { '&.MuiTableRow-hover:hover': { backgroundColor: 'transparent' } },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        root: { overflowWrap: 'break-word' },
        head: ({ theme }) => ({
          fontWeight: 600,
          color: theme.palette.text.secondary,
          backgroundColor: theme.palette.grey[100],
        }),
      },
    },
  },
});
