'use client';

import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import LinkIcon from '@mui/icons-material/Link';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import {
  fromRankRows,
  type QualificationRank,
  type RankRow,
  toRankRows,
} from '../../../common/crewProposal/einteilungRules';
import type { CatalogQualification } from '../../../common/crewProposal/qualificationCatalog';

/**
 * Ein Kürzel als Chip in den Farben aus BlaulichtSMS. Kürzel, die in keinem
 * Alarm vorkommen, bleiben neutral und tragen den Hinweis.
 */
export function QualificationChip({
  shortForm,
  catalog,
}: {
  shortForm: string;
  catalog: readonly CatalogQualification[];
}) {
  const t = useTranslations('einteilungRules');
  const known = catalog.find((q) => q.shortForm === shortForm);
  const chip = (
    <Chip
      size="small"
      label={shortForm}
      variant={known ? 'filled' : 'outlined'}
      sx={known ? { bgcolor: known.backgroundColor, color: known.color } : undefined}
    />
  );
  return (
    <Tooltip title={known ? known.name : t('notInAlarm')}>
      <span>{chip}</span>
    </Tooltip>
  );
}

/** Kürzel zur Auswahl: Katalog aus BlaulichtSMS plus bereits verwendete. */
export function shortFormOptions(
  catalog: readonly CatalogQualification[],
  used: readonly string[],
): string[] {
  return [...new Set([...catalog.map((q) => q.shortForm), ...used])];
}

function SortableRankRow({
  id,
  row,
  rank,
  first,
  catalog,
  options,
  onChange,
  onRemove,
}: {
  id: string;
  row: RankRow;
  rank: number;
  first: boolean;
  catalog: readonly CatalogQualification[];
  options: readonly string[];
  onChange: (row: RankRow) => void;
  onRemove: () => void;
}) {
  const t = useTranslations('einteilungRules');
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id });
  const tied = !first && row.tied;

  return (
    <Stack
      ref={setNodeRef}
      direction="row"
      spacing={1}
      sx={{
        alignItems: 'center',
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : 1,
        position: 'relative',
        zIndex: isDragging ? 1 : undefined,
      }}
    >
      <Box
        {...attributes}
        {...listeners}
        aria-label={t('dragToReorder')}
        sx={{
          display: 'flex',
          alignItems: 'center',
          color: 'text.secondary',
          cursor: 'grab',
          touchAction: 'none',
          p: 0.5,
        }}
      >
        <DragIndicatorIcon />
      </Box>
      <Typography
        sx={{ width: 32, textAlign: 'right', fontWeight: 600 }}
        color={tied ? 'text.secondary' : 'text.primary'}
        aria-label={t('rankLabel', { rank })}
      >
        {tied ? '=' : `${rank}.`}
      </Typography>
      <Autocomplete
        freeSolo
        size="small"
        options={[...options]}
        value={row.shortForm}
        inputValue={row.shortForm}
        onInputChange={(_, shortForm) => onChange({ ...row, shortForm })}
        sx={{ minWidth: 140, flex: 1 }}
        renderInput={(params) => <TextField {...params} label={t('qualification')} />}
      />
      {row.shortForm && <QualificationChip shortForm={row.shortForm} catalog={catalog} />}
      <Tooltip title={t('sameRank')}>
        <span>
          <IconButton
            size="small"
            aria-label={t('sameRank')}
            aria-pressed={tied}
            disabled={first}
            color={tied ? 'primary' : 'default'}
            onClick={() => onChange({ ...row, tied: !row.tied })}
          >
            <LinkIcon fontSize="small" />
          </IconButton>
        </span>
      </Tooltip>
      <IconButton size="small" aria-label={t('remove')} onClick={onRemove}>
        <DeleteIcon fontSize="small" />
      </IconButton>
    </Stack>
  );
}

/**
 * Rangliste bearbeiten: Die Reihenfolge ist der Rang (oben = 1), verschoben
 * wird per Drag & Drop. „Gleichwertig wie darüber" fasst Einträge zu einem
 * Rang zusammen. Gespeichert werden dichte Ränge (1, 2, 2, 3 …).
 */
export default function RankListEditor({
  value,
  onChange,
  catalog,
  options,
  label,
}: {
  value: QualificationRank[];
  onChange: (value: QualificationRank[]) => void;
  catalog: readonly CatalogQualification[];
  options: readonly string[];
  label: string;
}) {
  const t = useTranslations('einteilungRules');
  const rows = toRankRows(value);
  const ranks = fromRankRows(rows).map((entry) => entry.rank ?? 1);
  const ids = rows.map((_, index) => `rank-${index}`);
  const commit = (next: RankRow[]) => onChange(fromRankRows(next));
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    // Wer verschoben wird, bildet einen eigenen Rang; „gleichwertig" galt dem
    // Eintrag, der vorher darüber stand.
    const moved = rows.map((row, i) => (i === from ? { ...row, tied: false } : row));
    commit(arrayMove(moved, from, to));
  };

  return (
    <Box>
      <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
        {label}
      </Typography>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <Stack spacing={1}>
            {rows.map((row, index) => (
              <SortableRankRow
                key={ids[index]}
                id={ids[index]}
                row={row}
                rank={ranks[index]}
                first={index === 0}
                catalog={catalog}
                options={options}
                onChange={(next) => commit(rows.map((r, i) => (i === index ? next : r)))}
                onRemove={() => commit(rows.filter((_, i) => i !== index))}
              />
            ))}
          </Stack>
        </SortableContext>
      </DndContext>
      <Button
        size="small"
        startIcon={<AddIcon />}
        onClick={() => commit([...rows, { shortForm: '', tied: false }])}
        sx={{ mt: 0.5 }}
      >
        {t('addQualification')}
      </Button>
    </Box>
  );
}
