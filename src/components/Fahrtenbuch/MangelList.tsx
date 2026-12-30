'use client';

import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import PhotoLibraryIcon from '@mui/icons-material/PhotoLibrary';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useFormatter, useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { mangelItemName, MANGEL_STATUSES, type Mangel } from '../../common/mangel';
import DataTable, { DataTableColumn, useTableSort } from '../common/DataTable';
import { mangelStatusColor } from './mangelStatus';

export interface MangelListProps {
  mangel: Mangel[];
  /** Blendet die Fahrzeugspalte aus — in einer auf ein Fahrzeug gefilterten Sicht. */
  hideVehicle?: boolean;
  /** Nur Admins dürfen löschen; ohne Handler entfällt der Button. */
  onDelete?: (mangel: Mangel) => void;
  onEdit: (mangel: Mangel) => void;
}

type MangelSortField = 'status' | 'vehicle' | 'description' | 'reportedAt' | 'resolvedAt';

const compareText = new Intl.Collator('de', { numeric: true, sensitivity: 'base' }).compare;

function compareMangel(a: Mangel, b: Mangel, field: MangelSortField): number {
  switch (field) {
    case 'status':
      return MANGEL_STATUSES.indexOf(a.status) - MANGEL_STATUSES.indexOf(b.status);
    case 'vehicle':
      return compareText(mangelItemName(a), mangelItemName(b));
    case 'description':
      return compareText(a.description, b.description);
    default:
      return compareText(a[field] ?? '', b[field] ?? '');
  }
}

/**
 * Die Mängeltabelle. Bewusst ohne eigene Filter: Die Filter gehören auf die
 * Seite, damit dieselbe Tabelle auch in einer schon gefilterten Sicht steht,
 * ohne zwei konkurrierende Filterzustände zu haben.
 */
export default function MangelList({
  mangel,
  hideVehicle,
  onDelete,
  onEdit,
}: MangelListProps) {
  const t = useTranslations('fahrtenbuch.maengel');
  const format = useFormatter();

  const dateText = (iso?: string) => {
    if (!iso) return '';
    const date = new Date(iso);
    return Number.isNaN(date.getTime())
      ? ''
      : format.dateTime(date, { dateStyle: 'short', timeStyle: 'short' });
  };

  const sort = useTableSort<MangelSortField>('reportedAt', 'desc');
  const sorted = useMemo(() => {
    const direction = sort.direction === 'asc' ? 1 : -1;
    return [...mangel].sort((a, b) => compareMangel(a, b, sort.field) * direction);
  }, [mangel, sort.field, sort.direction]);

  if (mangel.length === 0) {
    return <Typography color="text.secondary">{t('noMangel')}</Typography>;
  }

  const status = (item: Mangel) => (
    <Chip
      size="small"
      color={mangelStatusColor(item.status)}
      label={t(`statuses.${item.status}` as 'statuses.open')}
    />
  );

  const description = (item: Mangel) => (
    <>
      <Typography variant="body2">{item.description}</Typography>
      {item.entryId && (
        <Typography variant="caption" color="text.secondary">
          {t('fromEntry')}
        </Typography>
      )}
      {/* Nur die Anzahl, keine Vorschaubilder: Jedes Bild braucht
          eine eigene signierte URL vom Server — für eine Liste mit
          dutzenden Zeilen wären das dutzende Aufrufe. Die Bilder
          selbst stehen einen Klick weiter im Dialog. */}
      {(item.images?.length ?? 0) > 0 && (
        <Stack
          direction="row"
          spacing={0.5}
          sx={{ alignItems: 'center', color: 'text.secondary' }}
        >
          <PhotoLibraryIcon fontSize="inherit" />
          <Typography variant="caption">
            {t('imageCount', { count: item.images?.length ?? 0 })}
          </Typography>
        </Stack>
      )}
    </>
  );

  const buttons = (item: Mangel) => (
    <Stack direction="row" spacing={0.5} sx={{ justifyContent: 'flex-end' }}>
      {/* `aria-label` zusätzlich zum Tooltip: Dessen `title`
          landet am `span`-Wrapper, der Knopf selbst bliebe ohne
          Beschriftung — für Screenreader wäre er dann namenlos. */}
      <Tooltip title={t('editMangel')}>
        <span>
          <IconButton
            size="small"
            aria-label={t('editMangel')}
            onClick={() => onEdit(item)}
          >
            <EditIcon fontSize="small" />
          </IconButton>
        </span>
      </Tooltip>
      {onDelete && (
        <Tooltip title={t('delete')}>
          <span>
            <IconButton
              size="small"
              aria-label={t('delete')}
              onClick={() => onDelete(item)}
            >
              <DeleteIcon fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>
      )}
    </Stack>
  );

  const columns: DataTableColumn<Mangel, MangelSortField>[] = [
    { id: 'status', label: t('status'), sortField: 'status', tight: true, render: status },
    ...(hideVehicle
      ? []
      : [
          {
            id: 'vehicle',
            label: t('vehicle'),
            sortField: 'vehicle' as const,
            tight: true,
            render: mangelItemName,
          },
        ]),
    {
      id: 'description',
      label: t('description'),
      sortField: 'description',
      padding: 'none',
      // Die Beschreibung öffnet die Bearbeitung: Der Stiftknopf am
      // Zeilenende ist ein kleines Ziel, und die Beschreibung ist die
      // breiteste Fläche der Zeile. `ButtonBase` statt eines
      // `onClick` an der Zelle, damit das Ziel fokussierbar und mit
      // der Tastatur bedienbar bleibt.
      render: (item) => (
        <ButtonBase
          onClick={() => onEdit(item)}
          // Die Zellen-Polsterung wandert in den Knopf, damit die
          // ganze Zelle das Ziel ist und nicht nur der Text.
          sx={{ width: '100%', px: 2, py: 0.75, display: 'block', textAlign: 'left' }}
        >
          {description(item)}
        </ButtonBase>
      ),
    },
    {
      id: 'reportedAt',
      label: t('reportedAt'),
      sortField: 'reportedAt',
      tight: true,
      render: (item) => (
        <>
          <Box>{dateText(item.reportedAt)}</Box>
          <Typography variant="caption" color="text.secondary">
            {item.reportedByName}
          </Typography>
        </>
      ),
    },
    {
      id: 'resolvedAt',
      label: t('resolvedAt'),
      sortField: 'resolvedAt',
      tight: true,
      render: (item) => dateText(item.resolvedAt),
    },
    {
      id: 'notes',
      label: t('notes'),
      tight: true,
      render: (item) => t('noteCount', { count: item.notes?.length ?? 0 }),
    },
    { id: 'actions', label: '', tight: true, align: 'right', render: buttons },
  ];

  return (
    <DataTable
      columns={columns}
      rows={sorted}
      rowKey={(item, index) => item.id ?? String(index)}
      sort={sort}
      renderCard={(item) => (
        <>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            {status(item)}
            <Typography variant="subtitle2" sx={{ flexGrow: 1 }}>
              {!hideVehicle && mangelItemName(item)}
            </Typography>
            {buttons(item)}
          </Stack>
          <ButtonBase
            onClick={() => onEdit(item)}
            sx={{ width: '100%', py: 0.5, display: 'block', textAlign: 'left' }}
          >
            {description(item)}
          </ButtonBase>
          <Typography variant="caption" color="text.secondary" component="div">
            {[
              `${t('reportedAt')}: ${dateText(item.reportedAt)}`,
              item.reportedByName,
              item.resolvedAt && `${t('resolvedAt')}: ${dateText(item.resolvedAt)}`,
              (item.notes?.length ?? 0) > 0 &&
                t('noteCount', { count: item.notes.length }),
            ]
              .filter(Boolean)
              .join(' · ')}
          </Typography>
        </>
      )}
    />
  );
}
