'use client';

import Alert from '@mui/material/Alert';
import Container from '@mui/material/Container';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { routeFeature } from '../../common/featureRoutes';
import useAtemschutzEinsatzdaten from '../../hooks/useAtemschutzEinsatzdaten';
import { useRouteEnabled } from '../../hooks/useFeature';
import { useFirecallId } from '../../hooks/useFirecall';

function DisabledNotice() {
  const t = useTranslations('groupFeatures');
  return (
    <Container maxWidth="md" sx={{ py: 4 }}>
      <Typography variant="h5" gutterBottom>
        {t('disabledTitle')}
      </Typography>
      <Typography>{t('disabledText')}</Typography>
    </Container>
  );
}

/**
 * Teams already under breathing apparatus must be brought to an end even if
 * the module was switched off meanwhile. Mounted only for a switched-off
 * module, so nobody else pays for the subscription.
 */
function RunningTeamsGate({ children }: { children: ReactNode }) {
  const t = useTranslations('groupFeatures');
  const { trupps } = useAtemschutzEinsatzdaten(useFirecallId());
  if (trupps.imEinsatz.length + trupps.zugeteilt.length === 0) return <DisabledNotice />;
  return (
    <>
      <Alert severity="warning">{t('runningTeams')}</Alert>
      {children}
    </>
  );
}

/**
 * Shows a notice instead of a page whose module the group has switched off.
 * Sits once around all pages. With the module on, the children stay at the
 * same place in the tree, so `FirecallView` is not remounted when the section
 * changes (see `app/einsatz/layout.tsx`).
 */
export default function FeatureGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isEnabled = useRouteEnabled();
  if (isEnabled(pathname)) return <>{children}</>;
  const { features, inFirecall } = routeFeature(pathname);
  if (inFirecall && features.includes('atemschutz')) {
    return <RunningTeamsGate>{children}</RunningTeamsGate>;
  }
  return <DisabledNotice />;
}
