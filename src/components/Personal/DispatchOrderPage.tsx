'use client';

import Container from '@mui/material/Container';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { can } from '../../common/permissions';
import useFahrtenbuchGroup from '../../hooks/useFahrtenbuchGroup';
import useFirebaseLogin from '../../hooks/useFirebaseLogin';
import { useCanAny } from '../../hooks/usePermissions';
import GroupSwitcher from '../groups/GroupSwitcher';
import CrewFunktionenTab from './einteilung/CrewFunktionenTab';
import EinteilungRulesAdmin from './einteilung/EinteilungRulesAdmin';
import HiddenRecipientsTab from './einteilung/HiddenRecipientsTab';
import PersonRanksTab from './einteilung/PersonRanksTab';
import VehicleOrderTab from './einteilung/VehicleOrderTab';

/**
 * Seite „Ausrückeordnung": alles, was die Fahrzeugeinteilung lenkt — welche
 * Fahrzeuge je Alarmstufe ausrücken, die Einteilungsregeln, der Rang je
 * Qualifikation und die Funktionen der Besatzung. Früher Reiter von „Personal", das jetzt nur den
 * Personalstand führt. Recht `personal.manage` wie dort.
 * Siehe docs/einteilung-vorschlag.md.
 */
export default function DispatchOrderPage() {
  const t = useTranslations('dispatchOrderPage');
  const { groups: allGroups, groupId, setGroupId } = useFahrtenbuchGroup(undefined, 'einteilung');
  const { isAdmin, groupRoles } = useFirebaseLogin();
  const canManageAny = useCanAny('personal.manage');
  const [tab, setTab] = useState<'order' | 'rules' | 'ranks' | 'funktionen' | 'hidden'>('order');
  const groups = useMemo(
    () => allGroups.filter((g) => can({ isAdmin, groupRoles }, g.id, 'personal.manage')),
    [allGroups, isAdmin, groupRoles],
  );

  if (!canManageAny) {
    return (
      <Container maxWidth="md" sx={{ py: 4 }}>
        <Typography>{t('noPermission')}</Typography>
      </Container>
    );
  }

  // Die gewählte Gruppe gilt seitenübergreifend, wie auf „Personal".
  const selected = groups.find((g) => g.id === groupId) ?? groups[0];

  return (
    <Container maxWidth="xl" sx={{ py: 3 }}>
      <Stack direction="row" spacing={2} sx={{ mb: 1, alignItems: 'center', flexWrap: 'wrap' }}>
        <Typography variant="h4" sx={{ flexGrow: 1 }}>
          {t('title')}
        </Typography>
        <GroupSwitcher groups={groups} value={selected?.id} onChange={setGroupId} />
      </Stack>
      <Typography color="text.secondary" sx={{ mb: 2 }}>
        {t('intro')}
      </Typography>
      {selected ? (
        <>
          <Tabs value={tab} onChange={(_, value) => setTab(value)} sx={{ mb: 2 }}>
            <Tab value="order" label={t('tabOrder')} />
            <Tab value="rules" label={t('tabRules')} />
            <Tab value="ranks" label={t('tabRanks')} />
            <Tab value="funktionen" label={t('tabFunktionen')} />
            <Tab value="hidden" label={t('tabHidden')} />
          </Tabs>
          {/* `key` verwirft den Zustand beim Gruppenwechsel. */}
          {tab === 'order' ? (
            <VehicleOrderTab key={selected.id} groupId={selected.id} />
          ) : tab === 'rules' ? (
            <EinteilungRulesAdmin key={selected.id} groupId={selected.id} />
          ) : tab === 'ranks' ? (
            <PersonRanksTab key={selected.id} groupId={selected.id} />
          ) : tab === 'funktionen' ? (
            <CrewFunktionenTab key={selected.id} groupId={selected.id} />
          ) : (
            <HiddenRecipientsTab key={selected.id} groupId={selected.id} />
          )}
        </>
      ) : (
        <Typography color="text.secondary">{t('noGroups')}</Typography>
      )}
    </Container>
  );
}
