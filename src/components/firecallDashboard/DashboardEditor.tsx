'use client';

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import AddIcon from '@mui/icons-material/Add';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import {
  addWidget,
  DASHBOARD_TEMPLATE_IDS,
  DASHBOARD_TEMPLATES,
  isWidgetId,
  moveWidget,
  removeWidget,
  reorderWidgets,
  resizeWidget,
  toStoredDashboard,
  WIDGET_IDS,
  type DashboardLayout,
  type DashboardTemplateId,
  type PlacedWidget,
  type WidgetId,
} from '../../common/firecallDashboard';
import DashboardGrid from './DashboardGrid';
import { WIDGETS } from './widgetCatalog';
import WidgetFrame from './WidgetFrame';

const noop = () => {};
/** The widgets differ in size, the others stay in place while one is dragged. */
const keepInPlace = () => null;

export interface DashboardEditorProps {
  layout: DashboardLayout;
  isAvailable: (id: WidgetId) => boolean;
  onSave: (template: DashboardTemplateId, widgets: readonly PlacedWidget[]) => void;
  onCancel: () => void;
}

/** Arranges the widgets; nothing is stored before "done". */
export default function DashboardEditor({
  layout,
  isAvailable,
  onSave,
  onCancel,
}: DashboardEditorProps) {
  const t = useTranslations('firecallDashboard');
  const [template, setTemplate] = useState(layout.template);
  const [widgets, setWidgets] = useState(layout.widgets);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const shown = widgets.filter(
    (w): w is PlacedWidget & { id: WidgetId } => isWidgetId(w.id) && isAvailable(w.id),
  );
  const shownIds = shown.map((w) => w.id);
  const addable = WIDGET_IDS.filter((id) => isAvailable(id) && !widgets.some((w) => w.id === id));
  const customized = !!toStoredDashboard(template, widgets).widgets;

  const applyTemplate = (id: DashboardTemplateId) => {
    setTemplate(id);
    setWidgets(DASHBOARD_TEMPLATES[id]);
  };
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    const from = shownIds.indexOf(active.id as WidgetId);
    const to = over ? shownIds.indexOf(over.id as WidgetId) : -1;
    if (from < 0 || to < 0 || from === to) return;
    setWidgets((list) => reorderWidgets(list, arrayMove(shownIds, from, to)));
  };

  return (
    <>
      <Alert
        severity="info"
        icon={false}
        sx={{ mb: 2, position: 'sticky', top: 64, zIndex: 3 }}
        action={
          <>
            <Button color="inherit" size="small" onClick={onCancel}>
              {t('edit.cancel')}
            </Button>
            <Button size="small" variant="contained" onClick={() => onSave(template, widgets)}>
              {t('edit.done')}
            </Button>
          </>
        }
      >
        {t('edit.hint')}
      </Alert>
      <Typography variant="subtitle2" component="h2">
        {t('edit.templates')}
      </Typography>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mb: 2 }}>
        {DASHBOARD_TEMPLATE_IDS.map((id) => (
          <Chip
            key={id}
            label={t(`templates.${id}`)}
            color={id === template && !customized ? 'primary' : 'default'}
            aria-pressed={id === template && !customized}
            onClick={() => applyTemplate(id)}
          />
        ))}
      </Box>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={shownIds} strategy={keepInPlace}>
          <DashboardGrid>
            {shown.map(({ id, size }, index) => (
              <WidgetFrame
                key={id}
                id={id}
                title={t(`widgets.${WIDGETS[id].titleKey}`)}
                size={size}
                expanded={false}
                onExpandedChange={noop}
                Content={WIDGETS[id].Content}
                editing={{
                  first: index === 0,
                  last: index === shown.length - 1,
                  onMove: (delta) => setWidgets((list) => moveWidget(list, id, delta, shownIds)),
                  onResize: (next) => setWidgets((list) => resizeWidget(list, id, next)),
                  onRemove: () => setWidgets((list) => removeWidget(list, id)),
                }}
              />
            ))}
          </DashboardGrid>
        </SortableContext>
      </DndContext>
      {addable.length > 0 && (
        <>
          <Typography variant="subtitle2" component="h2" sx={{ mt: 2 }}>
            {t('edit.add')}
          </Typography>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
            {addable.map((id) => (
              <Chip
                key={id}
                icon={<AddIcon />}
                variant="outlined"
                label={t(`widgets.${WIDGETS[id].titleKey}`)}
                onClick={() => setWidgets((list) => addWidget(list, id))}
              />
            ))}
          </Box>
        </>
      )}
    </>
  );
}
