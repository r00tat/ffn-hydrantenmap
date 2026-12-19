'use client';

import EditIcon from '@mui/icons-material/Edit';
import InfoIcon from '@mui/icons-material/Info';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import IconButton from '@mui/material/IconButton';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Tooltip from '@mui/material/Tooltip';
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

export interface EinsaetzeTableProps {
  firecalls: Firecall[];
  activeFirecallId?: string;
  /** Anzeigename einer Gruppe; ohne Angabe entfällt die Gruppenspalte. */
  groupName?: (groupId?: string) => string;
  showGroupColumn: boolean;
  /** Ob der Benutzer den Einsatz verwalten (also auswählen) darf. */
  isSelectable: (einsatz: Firecall) => boolean;
  /** Ohne Auswahlfunktion entfällt die Checkbox-Spalte. */
  showSelection: boolean;
  selected: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onToggleAll: (ids: string[], select: boolean) => void;
}

const clampSx = (lines: number) => ({
  display: '-webkit-box',
  WebkitLineClamp: lines,
  WebkitBoxOrient: 'vertical',
  overflow: 'hidden',
  overflowWrap: 'anywhere',
});

/**
 * Einsätze eines Jahres als Tabelle (ab `md`).
 *
 * Eine Tabelle richtet vergleichbare Felder (Datum, Gruppe, Status) in Spalten
 * aus, damit viele Einsätze überblickbar sind und sich für das Archivieren
 * mehrere auf einmal auswählen lassen; ein CSS-Raster aus Karten kann keine
 * Spalten ausrichten. Bewusst eine schlichte MUI-`Table` ohne DataGrid
 * (`@mui/x-data-grid` ist nicht installiert und für nach Jahren gruppierte
 * Listen mäßiger Größe unnötig); Spalten werden je Breite ausgeblendet. Auf dem
 * Handy erzwingt eine Tabelle waagerechtes Scrollen, dort gilt `EinsaetzeList`.
 */
export default function EinsaetzeTable({
  firecalls,
  activeFirecallId,
  groupName,
  showGroupColumn,
  isSelectable,
  showSelection,
  selected,
  onToggle,
  onToggleAll,
}: EinsaetzeTableProps) {
  const t = useTranslations();
  const selectableIds = firecalls
    .filter(isSelectable)
    .map((f) => f.id)
    .filter((id): id is string => !!id);
  const selectedCount = selectableIds.filter((id) => selected.has(id)).length;
  const allSelected = selectableIds.length > 0 && selectedCount === selectableIds.length;

  return (
    <Table size="small" className="t-einsaetze-table">
      <TableHead>
        <TableRow>
          {showSelection && (
            <TableCell padding="checkbox">
              <Checkbox
                className="t-einsaetze-select-all"
                size="small"
                disabled={selectableIds.length === 0}
                checked={allSelected}
                indeterminate={selectedCount > 0 && !allSelected}
                onChange={() => onToggleAll(selectableIds, !allSelected)}
                slotProps={{
                  input: { 'aria-label': t('einsaetze.selectAll') },
                }}
              />
            </TableCell>
          )}
          <TableCell>{t('einsaetze.colName')}</TableCell>
          <TableCell sx={{ whiteSpace: 'nowrap' }}>{t('einsaetze.colDate')}</TableCell>
          {showGroupColumn && <TableCell>{t('einsaetze.colGroup')}</TableCell>}
          <TableCell sx={{ display: { xs: 'none', lg: 'table-cell' } }}>
            {t('einsaetze.colDescription')}
          </TableCell>
          <TableCell align="right">{t('einsaetze.colActions')}</TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {firecalls.map((einsatz) => (
          <EinsatzTableRow
            key={einsatz.id}
            einsatz={einsatz}
            active={activeFirecallId === einsatz.id}
            groupName={groupName}
            showGroupColumn={showGroupColumn}
            showSelection={showSelection}
            selectable={isSelectable(einsatz)}
            checked={!!einsatz.id && selected.has(einsatz.id)}
            onToggle={onToggle}
          />
        ))}
      </TableBody>
    </Table>
  );
}

function EinsatzTableRow({
  einsatz,
  active,
  groupName,
  showGroupColumn,
  showSelection,
  selectable,
  checked,
  onToggle,
}: {
  einsatz: Firecall;
  active: boolean;
  groupName?: (groupId?: string) => string;
  showGroupColumn: boolean;
  showSelection: boolean;
  selectable: boolean;
  checked: boolean;
  onToggle: (id: string) => void;
}) {
  const t = useTranslations();
  const actions = useEinsatzRowActions(einsatz);

  return (
    <>
      <TableRow hover selected={checked} className="t-einsaetze-row">
        {showSelection && (
          <TableCell padding="checkbox">
            <Checkbox
              className="t-einsaetze-select-row"
              size="small"
              disabled={!selectable || !einsatz.id}
              checked={checked}
              onChange={() => einsatz.id && onToggle(einsatz.id)}
              slotProps={{
                input: {
                  'aria-label': t('einsaetze.selectRow', {
                    name: einsatz.name,
                  }),
                },
              }}
            />
          </TableCell>
        )}
        <TableCell sx={{ overflowWrap: 'anywhere' }}>
          <Typography variant="subtitle2" component="div">
            <FirecallLink
              href={`/einsatz/${einsatz.id}/details`}
              style={{ textDecoration: 'none', color: 'inherit' }}
            >
              {einsatz.name} {einsatz.fw} {active ? t('einsaetze.active') : ''}
            </FirecallLink>
            <EinsatzChips einsatz={einsatz} />
          </Typography>
          {einsatz.description && (
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{ ...clampSx(3), display: { xs: '-webkit-box', lg: 'none' } }}
            >
              {einsatz.description}
            </Typography>
          )}
        </TableCell>
        <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatTimestamp(einsatz.date)}</TableCell>
        {showGroupColumn && (
          <TableCell>{groupName ? groupName(einsatz.group) : einsatz.group}</TableCell>
        )}
        <TableCell sx={{ display: { xs: 'none', lg: 'table-cell' } }}>
          <Typography variant="body2" sx={clampSx(3)}>
            {einsatz.description}
          </Typography>
        </TableCell>
        <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
          <Box sx={{ display: 'inline-flex', alignItems: 'center' }}>
            <Tooltip title={t('einsaetze.activate')}>
              <Button size="small" className="t-einsatz-activate-button" onClick={actions.activate}>
                {t('einsaetze.activateButton')}
              </Button>
            </Tooltip>
            <Tooltip title={t('einsaetze.detailsTooltip')}>
              <IconButton
                size="small"
                className="t-einsatz-details-button"
                aria-label={t('einsaetze.detailsTooltip')}
                component={FirecallLink}
                href={`/einsatz/${einsatz.id}/details`}
              >
                <InfoIcon />
              </IconButton>
            </Tooltip>
            {/* Export und Lagekarte bringen ihren eigenen Knopf samt Dialog
                mit und stehen deshalb außerhalb des Überlaufmenüs. */}
            {einsatz.id && <FirecallExport firecallId={einsatz.id} />}
            {einsatz.id && <LagekarteExport firecallId={einsatz.id} />}
            <Tooltip title={t('common.edit')}>
              <IconButton
                size="small"
                className="t-einsatz-edit-button"
                aria-label={t('common.edit')}
                onClick={actions.openEdit}
              >
                <EditIcon />
              </IconButton>
            </Tooltip>
            <FirecallArchiveRowActions einsatz={einsatz} />
            <EinsatzOverflowMenu einsatz={einsatz} actions={actions} />
          </Box>
        </TableCell>
      </TableRow>
      <EinsatzRowDialogs einsatz={einsatz} dialogs={actions.dialogs} />
    </>
  );
}
