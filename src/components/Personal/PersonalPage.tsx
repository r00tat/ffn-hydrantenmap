'use client';

import Container from '@mui/material/Container';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import useFahrtenbuchGroup from '../../hooks/useFahrtenbuchGroup';
import GroupSwitcher from '../groups/GroupSwitcher';
import { can } from '../../common/permissions';
import useFirebaseLogin from '../../hooks/useFirebaseLogin';
import { useCanAny } from '../../hooks/usePermissions';
import PersonalAdmin from './PersonalAdmin';

/**
 * Seite „Personal" einer Gruppe — der eine Ort, an dem der Personalstand
 * gepflegt wird, den Fahrtenbuch, Bekleidung und Atemschutz lesen.
 *
 * Zugang mit `personal.manage` (Gruppen-Admin, Gerätemeister, Admin). Die
 * Grenze ziehen die Server Actions (`actionPermissionRequired`); die Prüfung
 * hier ist Bedienkomfort. Siehe docs/personal.md.
 */
export default function PersonalPage() {
  const t = useTranslations('personal');
  const { groups: allGroups, groupId, setGroupId } = useFahrtenbuchGroup();
  const { isAdmin, groupRoles } = useFirebaseLogin();
  const canManageAny = useCanAny('personal.manage');
  const groups = useMemo(
    () =>
      allGroups.filter((g) =>
        can({ isAdmin, groupRoles }, g.id, 'personal.manage'),
      ),
    [allGroups, isAdmin, groupRoles],
  );

  if (!canManageAny) {
    return (
      <Container maxWidth="md" sx={{ py: 4 }}>
        <Typography>{t('noPermission')}</Typography>
      </Container>
    );
  }

  // Die gewählte Gruppe gilt seitenübergreifend; ist es eine, deren Personal
  // der Benutzer nicht verwaltet, steht hier die erste, die er verwaltet.
  const selected = groups.find((g) => g.id === groupId) ?? groups[0];

  return (
    <Container maxWidth="xl" sx={{ py: 3 }}>
      <Stack
        direction="row"
        spacing={2}
        sx={{ mb: 1, alignItems: 'center', flexWrap: 'wrap' }}
      >
        <Typography variant="h4" sx={{ flexGrow: 1 }}>
          {t('title')}
        </Typography>
        <GroupSwitcher
          groups={groups}
          value={selected?.id}
          onChange={setGroupId}
        />
      </Stack>
      <Typography color="text.secondary" sx={{ mb: 2 }}>
        {t('intro')}
      </Typography>

      {!selected ? (
        <Typography color="text.secondary">{t('noGroups')}</Typography>
      ) : (
        // `key` verwirft Dialog-, Such- und Meldungszustand beim Gruppenwechsel.
        // Einteilungsregeln und Rang je Qualifikation stehen auf der Seite
        // „Ausrückeordnung".
        <PersonalAdmin key={selected.id} groupId={selected.id} groupName={selected.name} />
      )}
    </Container>
  );
}
