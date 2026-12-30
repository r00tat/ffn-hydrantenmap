'use client';

import DashboardCustomizeIcon from '@mui/icons-material/DashboardCustomize';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import MapIcon from '@mui/icons-material/Map';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import ShareIcon from '@mui/icons-material/Share';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useFirecallSelect } from '../../hooks/useFirecall';
import { useCan } from '../../hooks/usePermissions';
import ConfirmDialog from '../dialogs/ConfirmDialog';
import FirecallExport from '../firebase/FirecallExport';
import LagekarteExport from '../firebase/LagekarteExport';
import EinsatzDialog from '../FirecallItems/EinsatzDialog';
import FirecallShareDialog from '../firecallShare/FirecallShareDialog';
import FirecallLink from '../site/FirecallLink';
import { useDashboard } from './dashboardContext';
import { ActionIcon } from './widgetUi';

export interface FirecallHeaderProps {
  /** Missing without the permission. */
  onJumpToKostenersatz?: () => void;
  /** Missing for guests and while arranging. */
  onCustomize?: () => void;
}

/** Name of the firecall and everything that concerns it as a whole. */
export default function FirecallHeader({
  onJumpToKostenersatz,
  onCustomize,
}: FirecallHeaderProps) {
  const t = useTranslations('einsatzDetails');
  const tDashboard = useTranslations('firecallDashboard');
  const tCommon = useTranslations('common');
  const tArt = useTranslations('firecallArt');
  const { firecall, canWrite, patchFirecall } = useDashboard();
  const selectFirecall = useFirecallSelect();
  const canDelete = useCan(firecall.group, 'gruppe.manage');
  const [dialog, setDialog] = useState<'edit' | 'delete' | 'share'>();
  const close = () => setDialog(undefined);

  return (
    <>
      <Typography variant="h4" gutterBottom component="div" sx={{ overflowWrap: 'anywhere' }}>
        {firecall.name}
        {firecall.art && firecall.art !== 'einsatz' && (
          <Chip
            size="small"
            variant="outlined"
            label={tArt(firecall.art)}
            sx={{ ml: 1, verticalAlign: 'middle' }}
          />
        )}
      </Typography>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1, mb: 2 }}>
        <Button
          size="small"
          variant="contained"
          startIcon={<MapIcon />}
          component={FirecallLink}
          href={`/einsatz/${firecall.id}`}
          onClick={() => selectFirecall?.(firecall.id)}
        >
          {t('openMapButton')}
        </Button>
        <FirecallExport firecallId={firecall.id} />
        <LagekarteExport firecallId={firecall.id} />
        {canWrite && (
          <>
            <ActionIcon color="default" label={tCommon('edit')} onClick={() => setDialog('edit')}>
              <EditIcon />
            </ActionIcon>
            <ActionIcon
              color="default"
              label={t('createShareLink')}
              onClick={() => setDialog('share')}
            >
              <ShareIcon />
            </ActionIcon>
          </>
        )}
        {canDelete && (
          <ActionIcon color="error" label={tCommon('delete')} onClick={() => setDialog('delete')}>
            <DeleteIcon />
          </ActionIcon>
        )}
        {onJumpToKostenersatz && (
          <ActionIcon label={t('jumpToKostenersatz')} onClick={onJumpToKostenersatz}>
            <ReceiptLongIcon />
          </ActionIcon>
        )}
        {onCustomize && (
          <Button
            size="small"
            startIcon={<DashboardCustomizeIcon />}
            onClick={onCustomize}
            sx={{ ml: 'auto' }}
          >
            {tDashboard('customize')}
          </Button>
        )}
      </Box>

      {dialog === 'share' && (
        <FirecallShareDialog
          firecallId={firecall.id}
          firecallName={firecall.name}
          onClose={close}
        />
      )}
      {dialog === 'edit' && (
        <EinsatzDialog
          einsatz={firecall}
          onClose={(changed) => {
            close();
            if (changed) void patchFirecall(changed);
          }}
        />
      )}
      {dialog === 'delete' && (
        <ConfirmDialog
          title={tDashboard('deleteTitle', { name: firecall.name })}
          text={tDashboard('deleteText', { name: firecall.name })}
          onConfirm={(confirmed) => {
            close();
            if (confirmed) void patchFirecall({ deleted: true });
          }}
        />
      )}
    </>
  );
}
