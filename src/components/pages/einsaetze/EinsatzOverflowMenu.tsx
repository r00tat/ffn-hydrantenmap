'use client';

import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import InfoIcon from '@mui/icons-material/Info';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import ShareIcon from '@mui/icons-material/Share';
import IconButton from '@mui/material/IconButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import useFirecallNavigate from '../../../hooks/useFirecallNavigate';
import { Firecall } from '../../firebase/firestore';
import { EinsatzRowActions } from './useEinsatzRowActions';

/**
 * Überlaufmenü einer Zeile. Mit `includeBasic` (Handy) enthält es auch
 * Details und Bearbeiten, die in der Tabelle als eigene Knöpfe sichtbar sind.
 */
export default function EinsatzOverflowMenu({
  einsatz,
  actions,
  includeBasic = false,
}: {
  einsatz: Firecall;
  actions: EinsatzRowActions;
  includeBasic?: boolean;
}) {
  const t = useTranslations();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const navigateTo = useFirecallNavigate();
  const close = () => setAnchor(null);
  const run = (fn: () => void) => () => {
    close();
    fn();
  };
  const items = [
    includeBasic && (
      <MenuItem
        key="details"
        className="t-einsatz-menu-details"
        onClick={run(() => navigateTo(`/einsatz/${einsatz.id}/details`))}
      >
        <ListItemIcon>
          <InfoIcon fontSize="small" />
        </ListItemIcon>
        <ListItemText>{t('einsaetze.detailsTooltip')}</ListItemText>
      </MenuItem>
    ),
    includeBasic && (
      <MenuItem key="edit" className="t-einsatz-menu-edit" onClick={run(actions.openEdit)}>
        <ListItemIcon>
          <EditIcon fontSize="small" />
        </ListItemIcon>
        <ListItemText>{t('common.edit')}</ListItemText>
      </MenuItem>
    ),
    <MenuItem key="share" className="t-einsatz-menu-share" onClick={run(actions.openShare)}>
      <ListItemIcon>
        <ShareIcon fontSize="small" />
      </ListItemIcon>
      <ListItemText>{t('einsaetze.shareTooltip')}</ListItemText>
    </MenuItem>,
    actions.canKostenersatz && (
      <MenuItem
        key="kostenersatz"
        className="t-einsatz-menu-kostenersatz"
        onClick={run(actions.openKostenersatz)}
      >
        <ListItemIcon>
          <ReceiptLongIcon fontSize="small" color="primary" />
        </ListItemIcon>
        <ListItemText>{t('einsaetze.kostenersatzTooltip')}</ListItemText>
      </MenuItem>
    ),
    actions.canDelete && (
      <MenuItem key="delete" className="t-einsatz-menu-delete" onClick={run(actions.openDelete)}>
        <ListItemIcon>
          <DeleteIcon fontSize="small" color="error" />
        </ListItemIcon>
        <ListItemText>{t('common.delete')}</ListItemText>
      </MenuItem>
    ),
  ].filter(Boolean);

  return (
    <>
      <IconButton
        size="small"
        className="t-einsatz-more-button"
        aria-label={t('einsaetze.moreActions')}
        onClick={(e) => setAnchor(e.currentTarget)}
      >
        <MoreVertIcon />
      </IconButton>
      <Menu anchorEl={anchor} open={!!anchor} onClose={close}>
        {items}
      </Menu>
    </>
  );
}
