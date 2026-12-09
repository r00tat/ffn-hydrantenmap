'use client';

import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import DeleteIcon from '@mui/icons-material/Delete';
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
import { resolveFavorites } from '../../common/menuFavorites';
import useMenuFavorites from '../../hooks/useMenuFavorites';
import { favoritableItemsById, useDrawerItems } from '../site/drawerItems';

/**
 * Menü-Favoriten auf der Profilseite: Reihenfolge festlegen, entfernen und
 * Punkte hinzufügen. Dieselben Daten wie der Stern im Menü.
 */
export default function MenuFavoritesSettings() {
  const t = useTranslations('profile.menuFavorites');
  const { groups, isVisible } = useDrawerItems();
  const { favorites, enabled, isFavorite, toggle, move } = useMenuFavorites();

  if (!enabled) return null;

  const items = resolveFavorites(
    favorites,
    favoritableItemsById(groups),
    isVisible,
  );
  // Verschoben wird gegen die angezeigte Reihenfolge, nicht gegen die
  // gespeicherte mit ihren ausgeblendeten Einträgen.
  const shownIds = new Set(items.map((item) => item.id));

  return (
    <Box sx={{ mt: 2 }}>
      <Typography variant="h6">{t('title')}</Typography>
      <Typography variant="body2" color="text.secondary">
        {t('description')}
      </Typography>

      {items.length === 0 ? (
        <Typography sx={{ mt: 1 }}>{t('empty')}</Typography>
      ) : (
        <List dense aria-label={t('title')}>
          {items.map((item, index) => (
            <ListItem
              key={item.id}
              secondaryAction={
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
            </ListItem>
          ))}
        </List>
      )}

      <Accordion sx={{ mt: 1 }}>
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          {t('addHeading')}
        </AccordionSummary>
        <AccordionDetails>
          {groups.map((group) => {
            const children = group.children.filter(isVisible);
            if (children.length === 0) return null;
            return (
              <List
                key={group.id}
                dense
                subheader={<ListSubheader>{group.text}</ListSubheader>}
              >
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
