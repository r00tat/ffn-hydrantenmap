'use client';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { formatTimestamp } from '../../../common/time-format';
import { FirecallArchiveRowActions } from '../../archive/FirecallArchiveActions';
import FirecallExport from '../../firebase/FirecallExport';
import LagekarteExport from '../../firebase/LagekarteExport';
import { Firecall } from '../../firebase/firestore';
import FirecallLink from '../../site/FirecallLink';
import EinsatzChips from './EinsatzChips';
import EinsatzOverflowMenu from './EinsatzOverflowMenu';
import { EinsatzRowDialogs, useEinsatzRowActions } from './useEinsatzRowActions';

export interface EinsaetzeListProps {
  firecalls: Firecall[];
  activeFirecallId?: string;
  groupName?: (groupId?: string) => string;
  showGroupColumn: boolean;
}

/**
 * Einsätze eines Jahres als kompakte Liste (unter `md`, also auf dem Handy).
 * Dort würde eine Tabelle waagerechtes Scrollen erzwingen; die weniger
 * wichtigen Aktionen stehen im Überlaufmenü. Eine Auswahl gibt es nicht.
 */
export default function EinsaetzeList({
  firecalls,
  activeFirecallId,
  groupName,
  showGroupColumn,
}: EinsaetzeListProps) {
  return (
    <List dense disablePadding className="t-einsaetze-list">
      {firecalls.map((einsatz) => (
        <EinsatzListItem
          key={einsatz.id}
          einsatz={einsatz}
          active={activeFirecallId === einsatz.id}
          groupName={groupName}
          showGroupColumn={showGroupColumn}
        />
      ))}
    </List>
  );
}

function EinsatzListItem({
  einsatz,
  active,
  groupName,
  showGroupColumn,
}: {
  einsatz: Firecall;
  active: boolean;
  groupName?: (groupId?: string) => string;
  showGroupColumn: boolean;
}) {
  const t = useTranslations();
  const actions = useEinsatzRowActions(einsatz);
  const meta = [
    formatTimestamp(einsatz.date),
    showGroupColumn && (groupName ? groupName(einsatz.group) : einsatz.group),
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <ListItem divider className="t-einsaetze-list-item" sx={{ display: 'block' }}>
      <Typography variant="subtitle2" component="div" sx={{ overflowWrap: 'anywhere' }}>
        <FirecallLink
          href={`/einsatz/${einsatz.id}/details`}
          style={{ textDecoration: 'none', color: 'inherit' }}
        >
          {einsatz.name} {einsatz.fw} {active ? t('einsaetze.active') : ''}
        </FirecallLink>
        <EinsatzChips einsatz={einsatz} />
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {meta}
      </Typography>
      {einsatz.description && (
        <Typography
          variant="body2"
          sx={{
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
            overflowWrap: 'anywhere',
          }}
        >
          {einsatz.description}
        </Typography>
      )}
      <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap' }}>
        <Button size="small" className="t-einsatz-activate-button" onClick={actions.activate}>
          {t('einsaetze.activateButton')}
        </Button>
        {einsatz.id && <FirecallExport firecallId={einsatz.id} />}
        {einsatz.id && <LagekarteExport firecallId={einsatz.id} />}
        <FirecallArchiveRowActions einsatz={einsatz} />
        <EinsatzOverflowMenu einsatz={einsatz} actions={actions} includeBasic />
      </Box>
      <EinsatzRowDialogs einsatz={einsatz} dialogs={actions.dialogs} />
    </ListItem>
  );
}
