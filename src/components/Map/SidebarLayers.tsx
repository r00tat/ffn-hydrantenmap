'use client';

import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import AddIcon from '@mui/icons-material/Add';
import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import EditIcon from '@mui/icons-material/Edit';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import Accordion from '@mui/material/Accordion';
import AccordionDetails from '@mui/material/AccordionDetails';
import AccordionSummary from '@mui/material/AccordionSummary';
import Badge from '@mui/material/Badge';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import MuiLink from '@mui/material/Link';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { useFirecallId } from '../../hooks/useFirecall';
import useFirecallItemAdd from '../../hooks/useFirecallItemAdd';
import { useFirecallLayersSorted } from '../../hooks/useFirecallLayers';
import useLayerReorder from '../../hooks/useLayerReorder';
import { useMapEditorCanEdit } from '../../hooks/useMapEditor';
import FirecallItemDialog from '../FirecallItems/FirecallItemDialog';
import FirecallItemUpdateDialog from '../FirecallItems/FirecallItemUpdateDialog';
import { FirecallItem, FirecallLayer } from '../firebase/firestore';
import FirecallLink from '../site/FirecallLink';

const STORAGE_KEY = 'sidebar-layers-collapsed';

function LayerRow({
  layer,
  canEdit,
  onEdit,
}: {
  layer: FirecallLayer;
  canEdit: boolean;
  onEdit: () => void;
}) {
  const t = useTranslations('sidebar');
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: '' + layer.id, disabled: !canEdit });
  return (
    <Box
      ref={setNodeRef}
      sx={{
        display: 'flex',
        alignItems: 'center',
        minHeight: 34,
        borderRadius: 1,
        '&:hover': { bgcolor: 'action.hover' },
      }}
      style={{
        transform: CSS.Translate.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : undefined,
      }}
    >
      {canEdit && (
        <Box
          {...attributes}
          {...listeners}
          aria-label={t('moveLayer', { name: layer.name })}
          sx={{
            display: 'flex',
            p: 0.25,
            color: 'text.secondary',
            cursor: 'grab',
            touchAction: 'none',
          }}
        >
          <DragIndicatorIcon fontSize="small" />
        </Box>
      )}
      <Typography
        variant="body2"
        noWrap
        title={layer.name}
        sx={{ flex: 1, minWidth: 0, pl: canEdit ? 0.5 : 1 }}
      >
        {layer.name}
      </Typography>
      {canEdit && (
        <Tooltip title={t('editLayer')}>
          <IconButton
            size="small"
            aria-label={t('editLayerNamed', { name: layer.name })}
            onClick={onEdit}
          >
            <EditIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      )}
    </Box>
  );
}

/** Layers of the firecall, top of the list = drawn above the others. */
export default function SidebarLayers() {
  const t = useTranslations('sidebar');
  const firecallId = useFirecallId();
  const sortedLayers = useFirecallLayersSorted();
  const canEdit = useMapEditorCanEdit();
  const addItem = useFirecallItemAdd(undefined, { undoable: true });
  const [expanded, setExpanded] = useState(
    () => localStorage.getItem(STORAGE_KEY) !== 'true',
  );
  const [editId, setEditId] = useState<string>();
  const [adding, setAdding] = useState(false);

  const displayLayers = useMemo(
    () => [...sortedLayers].reverse(),
    [sortedLayers],
  );
  const reorder = useLayerReorder(displayLayers);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 150, tolerance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  if (firecallId === 'unknown') return null;

  const editLayer = displayLayers.find((l) => l.id === editId);
  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (over) reorder('' + active.id, '' + over.id);
  };
  const handleAdd = (item?: FirecallItem) => {
    setAdding(false);
    // The hook already reports a failure to the user.
    if (item) addItem(item).catch(() => undefined);
  };

  return (
    <Box sx={{ mt: 1.5 }}>
      <Accordion
        expanded={expanded}
        disableGutters
        onChange={(_, open) => {
          setExpanded(open);
          localStorage.setItem(STORAGE_KEY, open ? 'false' : 'true');
        }}
      >
        <AccordionSummary
          expandIcon={<ExpandMoreIcon />}
          sx={{ minHeight: 44, '& .MuiAccordionSummary-content': { my: 0.75 } }}
        >
          <Badge
            badgeContent={displayLayers.length}
            color="primary"
            max={99}
            sx={{ '& .MuiBadge-badge': { right: -16, top: 10 } }}
          >
            <Typography variant="subtitle2">{t('layers')}</Typography>
          </Badge>
        </AccordionSummary>
        <AccordionDetails sx={{ p: 1, pt: 0 }}>
          {displayLayers.length === 0 && (
            <Typography variant="body2" color="text.secondary" sx={{ py: 1 }}>
              {t('noLayers')}
            </Typography>
          )}
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={displayLayers.map((l) => '' + l.id)}
              strategy={verticalListSortingStrategy}
            >
              {displayLayers.map((layer) => (
                <LayerRow
                  key={layer.id}
                  layer={layer}
                  canEdit={canEdit}
                  onEdit={() => setEditId(layer.id)}
                />
              ))}
            </SortableContext>
          </DndContext>
          <Box sx={{ display: 'flex', alignItems: 'center', mt: 1 }}>
            {canEdit && (
              <Button
                size="small"
                startIcon={<AddIcon />}
                onClick={() => setAdding(true)}
              >
                {t('addLayer')}
              </Button>
            )}
            <MuiLink
              component={FirecallLink}
              href={`/einsatz/${firecallId}/ebenen`}
              variant="body2"
              sx={{ ml: 'auto', textDecoration: 'none' }}
            >
              {t('allLayers')}
            </MuiLink>
          </Box>
        </AccordionDetails>
      </Accordion>
      {editLayer && (
        <FirecallItemUpdateDialog
          item={editLayer}
          allowTypeChange={false}
          callback={() => setEditId(undefined)}
        />
      )}
      {adding && (
        <FirecallItemDialog
          type="layer"
          allowTypeChange={false}
          onClose={handleAdd}
        />
      )}
    </Box>
  );
}
