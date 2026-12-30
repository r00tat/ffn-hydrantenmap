'use client';

import AssignmentTurnedInIcon from '@mui/icons-material/AssignmentTurnedIn';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import PrintIcon from '@mui/icons-material/Print';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useFirecallFeature } from '../../../hooks/useFeature';
import useFirecallReportDownload from '../../../hooks/useFirecallReportDownload';
import FirecallLink from '../../site/FirecallLink';
import OnlineOnly from '../../site/OnlineOnly';
import { useDashboard, type WidgetProps } from '../dashboardContext';

/** The report as PDF and the way into the documentation in Sybos. */
export default function ReportWidget({ size }: WidgetProps) {
  const t = useTranslations('firecallDashboard.report');
  const tPrint = useTranslations('print');
  const { firecall } = useDashboard();
  const sybos = useFirecallFeature('sybos');
  const { loading, failed, download } = useFirecallReportDownload(firecall);

  return (
    <>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
        <OnlineOnly>
          <Button
            size="small"
            variant="contained"
            startIcon={<PictureAsPdfIcon />}
            loading={loading}
            loadingPosition="start"
            onClick={() => void download()}
          >
            {loading ? tPrint('pdfCreating') : tPrint('pdfDownload')}
          </Button>
        </OnlineOnly>
        {sybos && (
          <Button
            size="small"
            variant="outlined"
            startIcon={<AssignmentTurnedInIcon />}
            component={FirecallLink}
            href={`/einsatz/${firecall.id}/sybos`}
          >
            {t('sybos')}
          </Button>
        )}
        {size !== 'S' && (
          <Button
            size="small"
            variant="outlined"
            startIcon={<PrintIcon />}
            component={FirecallLink}
            href={`/einsatz/${firecall.id}/print`}
          >
            {t('print')}
          </Button>
        )}
      </Box>
      {failed && (
        <Typography variant="body2" color="error" sx={{ mt: 1 }}>
          {tPrint('pdfError')}
        </Typography>
      )}
      {size !== 'S' && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          {t('hint')}
        </Typography>
      )}
    </>
  );
}
