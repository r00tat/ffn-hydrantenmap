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
import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import Box from '@mui/material/Box';
import Checkbox from '@mui/material/Checkbox';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';

function SortableVehicleRow({
  id,
  name,
  position,
  onExclude,
}: {
  id: string;
  name: string;
  position: number;
  onExclude: () => void;
}) {
  const t = useTranslations('einteilungRules');
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
  });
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
      <Checkbox
        size="small"
        checked
        onChange={onExclude}
        slotProps={{ input: { 'aria-label': t('dispatchVehicleInclude', { name }) } }}
      />
      <Typography sx={{ width: 32, textAlign: 'right', fontWeight: 600 }}>{position}.</Typography>
      <Typography>{name}</Typography>
    </Stack>
  );
}

/**
 * Fahrzeuge einer Ausrückeordnung: angehakt rücken sie aus, per Drag & Drop
 * in der Reihenfolge, in der sie besetzt werden. Darunter die übrigen
 * Fahrzeuge des Katalogs zum Anhaken; ein angehaktes kommt ans Ende.
 */
export default function VehicleOrderEditor({
  vehicleNames,
  value,
  onChange,
}: {
  /** Fahrzeuge, die Personen aufnehmen, in Katalogreihenfolge. */
  vehicleNames: readonly string[];
  value: readonly string[];
  onChange: (order: string[]) => void;
}) {
  const t = useTranslations('einteilungRules');
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const ids = value.map((name) => `vehicle-${name}`);
  const others = vehicleNames.filter((name) => !value.includes(name));
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    onChange(arrayMove([...value], from, to));
  };

  return (
    <Paper variant="outlined" sx={{ p: 1.5 }}>
      {value.length === 0 && (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          {t('dispatchNoVehicles')}
        </Typography>
      )}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <Stack spacing={0.25}>
            {value.map((name, index) => (
              <SortableVehicleRow
                key={ids[index]}
                id={ids[index]}
                name={name}
                position={index + 1}
                onExclude={() => onChange(value.filter((v) => v !== name))}
              />
            ))}
          </Stack>
        </SortableContext>
      </DndContext>
      {others.length > 0 && (
        <Stack spacing={0.25} sx={{ mt: value.length ? 1 : 0 }}>
          {others.map((name) => (
            <Stack key={name} direction="row" spacing={1} sx={{ alignItems: 'center', pl: 4 }}>
              <Checkbox
                size="small"
                checked={false}
                onChange={() => onChange([...value, name])}
                slotProps={{ input: { 'aria-label': t('dispatchVehicleInclude', { name }) } }}
              />
              <Typography color="text.secondary">{name}</Typography>
            </Stack>
          ))}
        </Stack>
      )}
    </Paper>
  );
}
