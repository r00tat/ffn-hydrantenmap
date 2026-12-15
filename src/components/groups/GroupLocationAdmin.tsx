'use client';

import Breadcrumbs from '@mui/material/Breadcrumbs';
import Container from '@mui/material/Container';
import MuiLink from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import useFirebaseLogin from '../../hooks/useFirebaseLogin';
import { useCan } from '../../hooks/usePermissions';
import MonitorGroupSwitcher from '../monitor/MonitorGroupSwitcher';
import GroupSettings from './GroupSettings';
import ServiceAreaSettings from './ServiceAreaSettings';

/**
 * Eigene Feuerwehr, Standort des Feuerwehrhauses und Einsatzgebiet der Gruppe.
 * Lag früher in der Fahrtenbuch-Verwaltung; die Angaben gelten aber für die
 * ganze Gruppe (Fahrtenbuch, Ausrückeordnung, Anfahrt).
 */
export default function GroupLocationAdmin({ groupId }: { groupId: string }) {
  const t = useTranslations('groupLocation');
  const tGroups = useTranslations('groups');
  const canManage = useCan(groupId, 'gruppe.manage');
  const { myGroups } = useFirebaseLogin();
  const groupName = myGroups.find((g) => g.id === groupId)?.name ?? groupId;

  const header = (
    <Stack
      direction="row"
      spacing={2}
      sx={{ alignItems: 'center', mb: 2, flexWrap: 'wrap', rowGap: 1 }}
    >
      <Typography variant="h4" sx={{ flex: 1 }}>
        {t('title')}
      </Typography>
      <MonitorGroupSwitcher groupId={groupId} section="standort" />
    </Stack>
  );

  if (!canManage) {
    return (
      <Container maxWidth="lg" sx={{ py: 3 }}>
        {header}
        <Typography color="text.secondary">{t('noAccess')}</Typography>
      </Container>
    );
  }

  return (
    <Container maxWidth="lg" sx={{ py: 3 }}>
      <Breadcrumbs sx={{ mb: 2 }} aria-label={tGroups('breadcrumbs')}>
        <Typography color="text.secondary">{tGroups('title')}</Typography>
        <MuiLink component={Link} href={`/groups/${encodeURIComponent(groupId)}`} underline="hover">
          {groupName}
        </MuiLink>
        <Typography>{t('title')}</Typography>
      </Breadcrumbs>
      {header}
      <Stack spacing={3}>
        <GroupSettings groupId={groupId} />
        <ServiceAreaSettings groupId={groupId} />
      </Stack>
    </Container>
  );
}
