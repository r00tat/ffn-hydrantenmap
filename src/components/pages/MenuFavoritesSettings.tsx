'use client';

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import DeleteIcon from '@mui/icons-material/Delete';
import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import Accordion from '@mui/material/Accordion';
import AccordionDetails from '@mui/material/AccordionDetails';
import AccordionSummary from '@mui/material/AccordionSummary';
import Box from '@mui/material/Box';
import Checkbox from '@mui/material/Checkbox';
import IconButton from '@mui/material/IconButton';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import ListSubheader from '@mui/material/ListSubheader';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { moveVisible, resolveFavorites } from '../../common/menuFavorites';
import useMenuFavorites from '../../hooks/useMenuFavorites';
import { favoritableItemsById, useDrawerItems } from '../site/drawerItems';

/**
 * Ein Favorit in der sortierbaren Liste. Gezogen wird nur am Griff links,
 * damit Tippen und Scrollen auf dem Rest der Zeile normal bleiben.
 */
function SortableFavorite({
  id,
  dragLabel,
  actions,
  children,
}: {
  id: string;
  dragLabel: string;
  actions: ReactNode;
  children: ReactNode;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });

  return (
    <ListItem
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
      sx={{
        bgcolor: isDragging ? 'action.selected' : undefined,
        zIndex: isDragging ? 1 : undefined,
      }}
      secondaryAction={actions}
    >
      <Box
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={dragLabel}
        title={dragLabel}
        sx={{
          display: 'flex',
          alignItems: 'center',
          mr: 1,
          color: 'text.secondary',
          cursor: 'grab',
          '&:active': { cursor: 'grabbing' },
          // Sonst scrollt der Browser auf Touch-Geräten statt zu ziehen.
          touchAction: 'none',
        }}
      >
        <DragIndicatorIcon />
      </Box>
      {children}
    </ListItem>
  );
}

/**
 * Menü-Favoriten auf der Profilseite: Reihenfolge per Ziehen oder mit den
 * Pfeilen festlegen, entfernen und Punkte hinzufügen. Dieselben Daten wie der
 * Stern im Menü.
 */
export default function MenuFavoritesSettings() {
  const t = useTranslations('profile.menuFavorites');
  const { groups, isVisible } = useDrawerItems();
  const { favorites, enabled, isFavorite, toggle, move, reorder } = useMenuFavorites();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  if (!enabled) return null;

  const items = resolveFavorites(favorites, favoritableItemsById(groups), isVisible);
  // Verschoben wird gegen die angezeigte Reihenfolge, nicht gegen die
  // gespeicherte mit ihren ausgeblendeten Einträgen.
  const shownIds = new Set(items.map((item) => item.id));
  const visibleOrder = items.map((item) => item.id);

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over) return;
    reorder(moveVisible(visibleOrder, String(active.id), String(over.id)));
  };

  return (
    <Box sx={{ mt: 2 }}>
      <Typography variant="h6">{t('title')}</Typography>
      <Typography variant="body2" color="text.secondary">
        {t('description')}
      </Typography>

      {items.length === 0 ? (
        <Typography sx={{ mt: 1 }}>{t('empty')}</Typography>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={visibleOrder} strategy={verticalListSortingStrategy}>
            <List dense aria-label={t('title')}>
              {items.map((item, index) => (
                <SortableFavorite
                  key={item.id}
                  id={item.id}
                  dragLabel={t('drag', { name: item.text })}
                  actions={
                    <>
                      <Tooltip title={t('moveUp', { name: item.text })}>
                        <span>
                          <IconButton
                            aria-label={t('moveUp', { name: item.text })}
                            disabled={index === 0}
                            onClick={() => move(item.id, -1, shownIds)}
                          >
                            <ArrowUpwardIcon />
                          </IconButton>
                        </span>
                      </Tooltip>
                      <Tooltip title={t('moveDown', { name: item.text })}>
                        <span>
                          <IconButton
                            aria-label={t('moveDown', { name: item.text })}
                            disabled={index === items.length - 1}
                            onClick={() => move(item.id, 1, shownIds)}
                          >
                            <ArrowDownwardIcon />
                          </IconButton>
                        </span>
                      </Tooltip>
                      <Tooltip title={t('remove', { name: item.text })}>
                        <IconButton
                          edge="end"
                          aria-label={t('remove', { name: item.text })}
                          onClick={() => toggle(item.id)}
                        >
                          <DeleteIcon />
                        </IconButton>
                      </Tooltip>
                    </>
                  }
                >
                  <ListItemIcon>{item.icon}</ListItemIcon>
                  <ListItemText primary={item.text} />
                </SortableFavorite>
              ))}
            </List>
          </SortableContext>
        </DndContext>
      )}

      <Accordion sx={{ mt: 1 }}>
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>{t('addHeading')}</AccordionSummary>
        <AccordionDetails>
          {groups.map((group) => {
            const children = group.children.filter(isVisible);
            if (children.length === 0) return null;
            return (
              <List key={group.id} dense subheader={<ListSubheader>{group.text}</ListSubheader>}>
                {children.map((child) => (
                  <ListItem key={child.id} disablePadding>
                    <ListItemIcon>
                      <Checkbox
                        edge="start"
                        checked={isFavorite(child.id)}
                        onChange={() => toggle(child.id)}
                        slotProps={{ input: { 'aria-label': child.text } }}
                      />
                    </ListItemIcon>
                    <ListItemIcon>{child.icon}</ListItemIcon>
                    <ListItemText primary={child.text} />
                  </ListItem>
                ))}
              </List>
            );
          })}
        </AccordionDetails>
      </Accordion>
    </Box>
  );
}
