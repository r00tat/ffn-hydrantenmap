'use client';

import Alert from '@mui/material/Alert';
import Breadcrumbs from '@mui/material/Breadcrumbs';
import Container from '@mui/material/Container';
import FormControlLabel from '@mui/material/FormControlLabel';
import MuiLink from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Typography from '@mui/material/Typography';
import { doc, onSnapshot } from 'firebase/firestore';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { setGroupFeatureAction } from '../../app/groups/featureActions';
import {
  FEATURE_IDS,
  FEATURE_SCOPES,
  sanitizeDisabledFeatures,
  type FeatureId,
  type FeatureScope,
} from '../../common/features';
import useFirebaseLogin from '../../hooks/useFirebaseLogin';
import { useCan } from '../../hooks/usePermissions';
import { firestore } from '../firebase/firebase';
import { GROUP_COLLECTION_ID } from '../firebase/firestore';
import MonitorGroupSwitcher from '../monitor/MonitorGroupSwitcher';

const SCOPES: FeatureScope[] = ['group', 'firecall', 'tool'];

/** Switches the modules of a group, see docs/gruppen-funktionen.md. */
export default function GroupFeaturesAdmin({ groupId }: { groupId: string }) {
  const t = useTranslations('groupFeatures');
  const tGroups = useTranslations('groups');
  const canManage = useCan(groupId, 'gruppe.manage');
  const { myGroups, refresh } = useFirebaseLogin();
  const [disabled, setDisabled] = useState<FeatureId[]>();
  const [saving, setSaving] = useState<FeatureId>();
  const [error, setError] = useState<string>();
  const groupName = myGroups.find((g) => g.id === groupId)?.name ?? groupId;

  // Straight from the group document instead of `myGroups`: that way a global
  // admin sees groups they are not a member of, and changes by others show up.
  useEffect(() => {
    if (!canManage) return;
    return onSnapshot(
      doc(firestore, GROUP_COLLECTION_ID, groupId),
      (snapshot) => setDisabled(sanitizeDisabledFeatures(snapshot.data()?.disabledFeatures)),
      (err) => {
        console.error('failed to load group features', err);
        setError(t('loadFailed'));
      },
    );
  }, [canManage, groupId, t]);

  const toggle = async (feature: FeatureId, enabled: boolean) => {
    setSaving(feature);
    setError(undefined);
    try {
      const result = await setGroupFeatureAction({ groupId, feature, enabled });
      if (!result.success) throw new Error(result.error);
      setDisabled((prev) =>
        enabled ? prev?.filter((f) => f !== feature) : [...(prev ?? []), feature],
      );
      // Menu and pages of this device read `myGroups`.
      await refresh();
    } catch (err) {
      console.error('failed to save group feature', err);
      setError(t('saveFailed'));
    } finally {
      setSaving(undefined);
    }
  };

  return (
    <Container maxWidth="md" sx={{ py: 3 }}>
      <Breadcrumbs sx={{ mb: 2 }} aria-label={tGroups('breadcrumbs')}>
        <Typography color="text.secondary">{tGroups('title')}</Typography>
        <MuiLink component={Link} href={`/groups/${encodeURIComponent(groupId)}`} underline="hover">
          {groupName}
        </MuiLink>
        <Typography>{t('title')}</Typography>
      </Breadcrumbs>
      <Stack direction="row" spacing={2} sx={{ alignItems: 'center', mb: 2, flexWrap: 'wrap' }}>
        <Typography variant="h4" sx={{ flex: 1 }}>
          {t('title')}
        </Typography>
        <MonitorGroupSwitcher groupId={groupId} section="funktionen" />
      </Stack>
      {!canManage ? (
        <Typography color="text.secondary">{t('noAccess')}</Typography>
      ) : (
        <Stack spacing={3}>
          <Typography>{t('intro')}</Typography>
          <Alert severity="info">{t('parentHint')}</Alert>
          {error && <Alert severity="error">{error}</Alert>}
          {SCOPES.map((scope) => (
            <Paper key={scope} variant="outlined" sx={{ p: 2 }}>
              <Typography variant="h6">{t(`scopes.${scope}`)}</Typography>
              <Stack spacing={1.5} sx={{ mt: 1 }}>
                {FEATURE_IDS.filter((id) => FEATURE_SCOPES[id] === scope).map((id) => (
                  <FormControlLabel
                    key={id}
                    sx={{ alignItems: 'flex-start' }}
                    control={
                      <Switch
                        checked={!disabled?.includes(id)}
                        disabled={!disabled || !!saving}
                        onChange={(_, checked) => void toggle(id, checked)}
                        slotProps={{ input: { 'aria-label': t(`features.${id}.name`) } }}
                      />
                    }
                    label={
                      <>
                        <Typography>{t(`features.${id}.name`)}</Typography>
                        <Typography variant="body2" color="text.secondary">
                          {t(`features.${id}.description`)}
                        </Typography>
                      </>
                    }
                  />
                ))}
              </Stack>
            </Paper>
          ))}
        </Stack>
      )}
    </Container>
  );
}
