'use client';

import { useCallback, useMemo, useState } from 'react';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import QrCode2Icon from '@mui/icons-material/QrCode2';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Container from '@mui/material/Container';
import Fab from '@mui/material/Fab';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemText from '@mui/material/ListItemText';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  ATEMSCHUTZ_GERAET_TYPEN,
  geraetLabel,
  geraetNebenkennungen,
  normalizeCode,
  lookupKeys,
  type AtemschutzGeraet,
  type AtemschutzGeraetTyp,
} from '../../../common/atemschutz';
import ConfirmDialog from '../../dialogs/ConfirmDialog';
import AtemschutzAdminGuard from './AtemschutzAdminGuard';
import useAtemschutzGeraete from '../../../hooks/useAtemschutzGeraete';
import useFahrtenbuchGroup from '../../../hooks/useFahrtenbuchGroup';
import GroupSwitcher from '../../groups/GroupSwitcher';
import { can } from '../../../common/permissions';
import useFirebaseLogin from '../../../hooks/useFirebaseLogin';
import {
  deleteAtemschutzGeraet,
  saveAtemschutzGeraet,
  type GeraetInput,
} from '../atemschutzActions';
import GeraetDialog from './GeraetDialog';
import GeraetImportDialog from './GeraetImportDialog';
import GeraetQrDialog from './GeraetQrDialog';
import StammdatenSettings from '../../groups/StammdatenSettings';
import InspectionTypeSettings from './InspectionTypeSettings';
import RechnungSettings from './RechnungSettings';
import {
  adminTabFromParam,
  visibleAdminTabs,
  type AtemschutzAdminTabKey,
} from './atemschutzAdminTabs';

type TypFilter = AtemschutzGeraetTyp | 'alle';

export default function AtemschutzAdmin() {
  const t = useTranslations('atemschutz');
  const tCommon = useTranslations('common');
  const { groups: allGroups, groupId, setGroupId } = useFahrtenbuchGroup(undefined, 'atemschutz');
  const { isAdmin, groupRoles } = useFirebaseLogin();
  const router = useRouter();
  const searchParams = useSearchParams();
  const setTab = useCallback(
    (next: AtemschutzAdminTabKey) => {
      const params = new URLSearchParams(searchParams.toString());
      params.set('tab', next);
      router.replace(`?${params.toString()}`, { scroll: false });
    },
    [router, searchParams],
  );
  // Zur Auswahl stehen die Gruppen mit `gruppe.manage` oder
  // `kostenersatz.use` (nur Reiter „Verrechnung"). Keine Sicherheitsgrenze —
  // die ist `actionPermissionRequired` in den Actions; hier stehen bloß keine
  // Gruppen zur Auswahl, die ohnehin abgewiesen würden.
  const groups = useMemo(
    () =>
      allGroups.filter(
        (g) =>
          can({ isAdmin, groupRoles }, g.id, 'gruppe.manage') ||
          can({ isAdmin, groupRoles }, g.id, 'kostenersatz.use') ||
          can({ isAdmin, groupRoles }, g.id, 'atemschutz.pruefen'),
      ),
    [allGroups, isAdmin, groupRoles],
  );
  const canManage = !!groupId && can({ isAdmin, groupRoles }, groupId, 'gruppe.manage');
  // Die Geräteliste liest nur, wer sie auch sieht.
  const { geraete, feuerwehren } = useAtemschutzGeraete(
    canManage && groupId ? [groupId] : [],
  );
  const visibleTabs = visibleAdminTabs({
    canManage,
    canBill: !!groupId && can({ isAdmin, groupRoles }, groupId, 'kostenersatz.use'),
    canInspect: !!groupId && can({ isAdmin, groupRoles }, groupId, 'atemschutz.pruefen'),
  });
  // Der aktive Reiter steht in der URL, nicht im State — dasselbe Muster wie
  // am Sammelplatz: Sonst landet die Zurück-Taste auf der vorigen Seite statt
  // auf dem vorigen Reiter, und ein Neuladen fällt auf den ersten zurück.
  const tab = adminTabFromParam(searchParams.get('tab'), visibleTabs);

  const [typFilter, setTypFilter] = useState<TypFilter>('alle');
  const [suche, setSuche] = useState('');
  const [zeigeInaktive, setZeigeInaktive] = useState(false);
  const [editGeraet, setEditGeraet] = useState<AtemschutzGeraet | undefined>();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [loeschKandidat, setLoeschKandidat] = useState<AtemschutzGeraet>();
  const [importOpen, setImportOpen] = useState(false);
  const [qrGeraet, setQrGeraet] = useState<AtemschutzGeraet>();

  const gefiltert = useMemo(() => {
    // Die Suche geht über dieselben normalisierten Kennungen wie der Scanner:
    // Wer „2.16.19" tippt, soll dasselbe finden wie wer den Code scannt.
    const needle = normalizeCode(suche);
    return geraete.filter((g) => {
      if (!zeigeInaktive && g.active === false) return false;
      if (typFilter !== 'alle' && g.typ !== typFilter) return false;
      if (!needle) return true;
      if (lookupKeys(g).some((key) => key.includes(needle))) return true;
      return normalizeCode(g.bezeichnung).includes(needle);
    });
  }, [geraete, suche, typFilter, zeigeInaktive]);

  const handleSave = async (input: GeraetInput) => {
    if (!groupId) return;
    await saveAtemschutzGeraet(groupId, editGeraet?.id, input);
  };

  const handleDelete = async () => {
    if (!groupId || !loeschKandidat?.id) return;
    await deleteAtemschutzGeraet(groupId, loeschKandidat.id);
    setLoeschKandidat(undefined);
  };

  return (
    <AtemschutzAdminGuard>
      <Container maxWidth="lg" sx={{ py: 3 }}>
        <Stack
          direction="row"
          spacing={2}
          sx={{ mb: 2, alignItems: 'center', flexWrap: 'wrap' }}
        >
          <Typography variant="h4" sx={{ flexGrow: 1 }}>
            {t('admin.title')}
          </Typography>
          <GroupSwitcher
            groups={groups}
            value={groupId}
            onChange={setGroupId}
          />
        </Stack>

        {groups.length === 0 || !groupId ? (
          <Typography color="text.secondary">{t('admin.noGroups')}</Typography>
        ) : (
          <>
            <Tabs
              value={tab}
              onChange={(_, next: AtemschutzAdminTabKey) => setTab(next)}
              sx={{ mb: 2, borderBottom: 1, borderColor: 'divider' }}
            >
              {visibleTabs.map((key) => (
                <Tab
                  key={key}
                  value={key}
                  label={t(`admin.tabs.${key}` as 'admin.tabs.geraete')}
                />
              ))}
            </Tabs>

            {tab === 'pruefarten' && (
              <InspectionTypeSettings key={groupId} groupId={groupId} />
            )}

            {tab === 'rechnung' && <RechnungSettings groupId={groupId} />}

            {tab === 'stammdaten' && <StammdatenSettings groupId={groupId} />}

            {tab === 'geraete' && (
              <>
              <Stack
                direction="row"
                spacing={2}
                sx={{ mb: 2, alignItems: 'center', flexWrap: 'wrap' }}
              >
                <TextField
                  size="small"
                  label={t('admin.search')}
                  value={suche}
                  onChange={(e) => setSuche(e.target.value)}
                  sx={{ minWidth: 200 }}
                />
                <TextField
                  select
                  size="small"
                  label={t('admin.filterTyp')}
                  value={typFilter}
                  onChange={(e) => setTypFilter(e.target.value as TypFilter)}
                  sx={{ minWidth: 160 }}
                >
                  <MenuItem value="alle">{t('admin.filterAll')}</MenuItem>
                  {ATEMSCHUTZ_GERAET_TYPEN.map((typ) => (
                    <MenuItem key={typ} value={typ}>
                      {t(`typ.${typ}`)}
                    </MenuItem>
                  ))}
                </TextField>
                <FormControlLabel
                  control={
                    <Switch
                      checked={zeigeInaktive}
                      onChange={(e) => setZeigeInaktive(e.target.checked)}
                    />
                  }
                  label={t('admin.showInactive')}
                />
                <Box sx={{ flexGrow: 1 }} />
                <Typography variant="body2" color="text.secondary">
                  {t('admin.count', { count: gefiltert.length })}
                </Typography>
                <Button
                  startIcon={<UploadFileIcon />}
                  onClick={() => setImportOpen(true)}
                >
                  {t('import.button')}
                </Button>
              </Stack>

              {gefiltert.length === 0 ? (
                <Typography color="text.secondary">{t('admin.empty')}</Typography>
              ) : (
                <List dense>
                  {gefiltert.map((g) => (
                    <ListItem
                      key={g.id}
                      divider
                      secondaryAction={
                        <Stack direction="row" spacing={0.5}>
                          <Tooltip title={t('qr.button')}>
                            <span>
                              <IconButton onClick={() => setQrGeraet(g)}>
                                <QrCode2Icon />
                              </IconButton>
                            </span>
                          </Tooltip>
                          <Tooltip title={t('admin.edit', { name: g.bezeichnung })}>
                            <IconButton
                              edge="end"
                              onClick={() => {
                                setEditGeraet(g);
                                setDialogOpen(true);
                              }}
                            >
                              <EditIcon />
                            </IconButton>
                          </Tooltip>
                          <Tooltip
                            title={t('admin.delete', { name: g.bezeichnung })}
                          >
                            <IconButton edge="end" onClick={() => setLoeschKandidat(g)}>
                              <DeleteIcon />
                            </IconButton>
                          </Tooltip>
                        </Stack>
                      }
                    >
                      <ListItemText
                        primary={
                          <Stack
                            direction="row"
                            spacing={1}
                            sx={{ alignItems: 'center', flexWrap: 'wrap' }}
                          >
                            {/* Die Inventarnummer führt, nicht die
                                Flaschennummer: Sie steht auf dem aufgeklebten
                                Etikett und ist die, nach der gesucht und
                                gescannt wird. Die übrigen Kennungen stehen in
                                der Zeile darunter. */}
                            <span>{geraetLabel(g)}</span>
                            <Chip size="small" label={t(`typ.${g.typ}`)} />
                            {g.active === false && (
                              <Chip
                                size="small"
                                color="default"
                                variant="outlined"
                                label={t('admin.showInactive')}
                              />
                            )}
                          </Stack>
                        }
                        secondary={[g.feuerwehr, ...geraetNebenkennungen(g)]
                          .filter(Boolean)
                          .join(' · ')}
                      />
                    </ListItem>
                  ))}
                </List>
              )}

              <Tooltip title={t('admin.add')}>
                <Fab
                  color="primary"
                  sx={{ position: 'fixed', bottom: 24, right: 24 }}
                  onClick={() => {
                    setEditGeraet(undefined);
                    setDialogOpen(true);
                  }}
                >
                  <AddIcon />
                </Fab>
              </Tooltip>

              {qrGeraet && (
                <GeraetQrDialog
                  key={qrGeraet.id}
                  open
                  geraet={qrGeraet}
                  onClose={() => setQrGeraet(undefined)}
                />
              )}

              {importOpen && (
                // `onDone` bleibt leer: `useAtemschutzGeraete` hängt an einem
                // Firestore-Listener und zieht die neuen Dokumente von selbst
                // nach — ein Neuladen von Hand wäre ein zweiter Weg, auf dem die
                // Liste veralten kann.
                <GeraetImportDialog
                  open
                  groupId={groupId}
                  onClose={() => setImportOpen(false)}
                  onDone={() => undefined}
                />
              )}

              {dialogOpen && (
                <GeraetDialog
                  key={editGeraet?.id ?? 'new'}
                  open={dialogOpen}
                  geraet={editGeraet}
                  feuerwehren={feuerwehren}
                  groupId={groupId}
                  onClose={() => setDialogOpen(false)}
                  onSave={handleSave}
                />
              )}

              {/* `ConfirmDialog` hält sein `open` in eigenem State, der nur beim
                  ersten Rendern gesetzt wird — deshalb bedingt gemountet statt
                  dauerhaft mit `open={...}`. */}
              {loeschKandidat && (
                <ConfirmDialog
                  title={tCommon('confirmTitle')}
                  text={t('admin.deleteConfirm', {
                    name: loeschKandidat.bezeichnung,
                  })}
                  yes={tCommon('yes')}
                  no={tCommon('no')}
                  onConfirm={(confirmed) => {
                    if (confirmed) {
                      void handleDelete();
                    } else {
                      setLoeschKandidat(undefined);
                    }
                  }}
                />
              )}
              </>
            )}
          </>
        )}
      </Container>
    </AtemschutzAdminGuard>
  );
}
