'use client';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Drawer from '@mui/material/Drawer';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';
import useFirecallNavigate from '../../../hooks/useFirecallNavigate';
import { useFirecallSelect } from '../../../hooks/useFirecall';
import { useCan } from '../../../hooks/usePermissions';
import ConfirmDialog from '../../dialogs/ConfirmDialog';
import EinsatzDialog from '../../FirecallItems/EinsatzDialog';
import { Firecall } from '../../firebase/firestore';
import FirecallShareDialog from '../../firecallShare/FirecallShareDialog';
import { KostenersatzList } from '../../Kostenersatz';
import useFirecallUpdate from './useFirecallUpdate';

/**
 * Zustand und Rechte der Aktionen einer Einsatz-Zeile. Der Zustand liegt in
 * der Zeile (nicht im Überlaufmenü), damit die Dialoge nicht mit dem Menü
 * verschwinden. Gerendert werden die Dialoge von `EinsatzRowDialogs`.
 */
export function useEinsatzRowActions(einsatz: Firecall) {
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [kostenersatzOpen, setKostenersatzOpen] = useState(false);
  const updateFirecall = useFirecallUpdate();
  // Löschen darf, wer in der Gruppe des Einsatzes `gruppe.manage` hat —
  // globaler Admin oder Gruppen-Admin.
  const canDelete = useCan(einsatz.group, 'gruppe.manage');
  // Kostenersatz am Einsatz nur mit dem Recht in dessen Gruppe — die Regeln
  // lassen die Berechnungen sonst nicht lesen.
  const canKostenersatz = useCan(einsatz.group, 'kostenersatz.use');
  const setFirecallId = useFirecallSelect();
  const navigate = useFirecallNavigate();

  const activate = useCallback(() => {
    if (setFirecallId) {
      setFirecallId(einsatz.id);
    }
    navigate(`/einsatz/${einsatz.id}`);
  }, [setFirecallId, navigate, einsatz.id]);

  const onEditClose = useCallback(
    (fzg?: Firecall) => {
      setEditOpen(false);
      if (fzg) {
        updateFirecall(fzg);
      }
    },
    [updateFirecall],
  );
  const onDeleteConfirm = useCallback(
    (result: boolean) => {
      setDeleteOpen(false);
      if (result) {
        updateFirecall({ ...einsatz, deleted: true });
      }
    },
    [updateFirecall, einsatz],
  );

  return {
    canDelete,
    canKostenersatz,
    activate,
    openEdit: () => setEditOpen(true),
    openDelete: () => setDeleteOpen(true),
    openShare: () => setShareOpen(true),
    openKostenersatz: () => setKostenersatzOpen(true),
    dialogs: {
      editOpen,
      deleteOpen,
      shareOpen,
      kostenersatzOpen,
      onEditClose,
      onDeleteConfirm,
      closeShare: () => setShareOpen(false),
      closeKostenersatz: () => setKostenersatzOpen(false),
      canKostenersatz,
    },
  };
}

export type EinsatzRowActions = ReturnType<typeof useEinsatzRowActions>;

export function EinsatzRowDialogs({
  einsatz,
  dialogs,
}: {
  einsatz: Firecall;
  dialogs: EinsatzRowActions['dialogs'];
}) {
  const t = useTranslations();
  return (
    <>
      {dialogs.editOpen && <EinsatzDialog onClose={dialogs.onEditClose} einsatz={einsatz} />}
      {dialogs.shareOpen && einsatz.id && (
        <FirecallShareDialog
          firecallId={einsatz.id}
          firecallName={einsatz.name}
          onClose={dialogs.closeShare}
        />
      )}
      {dialogs.deleteOpen && (
        <ConfirmDialog
          title={t('einsaetze.deleteTitle', {
            name: einsatz.name,
            date: einsatz.date || '',
          })}
          text={t('einsaetze.deleteConfirm', {
            name: einsatz.name,
            date: einsatz.date || '',
          })}
          onConfirm={dialogs.onDeleteConfirm}
        />
      )}
      <Drawer
        anchor="right"
        open={dialogs.kostenersatzOpen}
        onClose={dialogs.closeKostenersatz}
        slotProps={{
          paper: { sx: { width: { xs: '100%', sm: 500, md: 600 }, p: 2 } },
        }}
      >
        <Box
          sx={{
            mb: 2,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <Typography variant="h6">{einsatz.name}</Typography>
          <Button onClick={dialogs.closeKostenersatz}>{t('common.close')}</Button>
        </Box>
        {einsatz.id && dialogs.canKostenersatz && <KostenersatzList firecallId={einsatz.id} />}
      </Drawer>
    </>
  );
}
