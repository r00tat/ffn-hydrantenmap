import ExpandLess from '@mui/icons-material/ExpandLess';
import ExpandMore from '@mui/icons-material/ExpandMore';
import StarIcon from '@mui/icons-material/Star';
import StarBorderIcon from '@mui/icons-material/StarBorder';
import Box from '@mui/material/Box';
import Collapse from '@mui/material/Collapse';
import Divider from '@mui/material/Divider';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import ListSubheader from '@mui/material/ListSubheader';
import { useTranslations } from 'next-intl';
import FirecallLink from './FirecallLink';
import { usePathname } from 'next/navigation';
import React, { useCallback, useEffect, useState } from 'react';
import { useFirecallId } from '../../hooks/useFirecall';
import useMenuFavorites from '../../hooks/useMenuFavorites';
import { buildDocumentTitle } from '../../common/documentTitle';
import { resolveFavorites } from '../../common/menuFavorites';
import {
  favoritableItemsById,
  type DrawerGroup,
  type DrawerLink,
  useDrawerItems,
} from './drawerItems';

/**
 * Stern am Menüpunkt: am Desktop nur bei Hover oder Fokus, auf Touch-Geräten
 * dezent immer sichtbar. Ein gesetzter Favorit bleibt immer sichtbar.
 */
const FAVORITE_TOGGLE_SX = {
  '& .favorite-toggle': { opacity: 0.5 },
  '& .favorite-toggle.is-favorite': { opacity: 1 },
  '@media (hover: hover)': {
    '& .favorite-toggle:not(.is-favorite)': { opacity: 0 },
    '&:hover .favorite-toggle, & .favorite-toggle:focus-visible': {
      opacity: 1,
    },
  },
};

function resolveHref(item: DrawerLink, firecallId: string | undefined): string {
  if (item.einsatzSection != null && firecallId && firecallId !== 'unknown') {
    return `/einsatz/${firecallId}${item.einsatzSection ? `/${item.einsatzSection}` : ''}`;
  }
  return item.href;
}

/** Zustand direkt nach einem Seitenwechsel: nur die aktive Gruppe ist offen. */
function defaultOpen(group?: string): Record<string, boolean> {
  return group ? { [group]: true } : {};
}

/**
 * Eindeutige Kennung eines Menüpunkts. Zwei Punkte können dasselbe Ziel haben —
 * ohne laufenden Einsatz zeigen „Karte" und „Details" beide auf `/` —, markiert
 * werden darf aber nur einer.
 */
function itemKey(text: string, group?: string): string {
  return `${group ?? ''}|${text}`;
}

/**
 * Trifft der Link die aktuelle Seite? `/fahrtenbuch` passt auch auf
 * `/fahrtenbuch/maengel`, damit Unterseiten ihre Gruppe öffnen — welcher der
 * passenden Links markiert wird, entscheidet {@link findActive}.
 */
function isActiveCandidate(pathname: string, href: string): boolean {
  if (!href || href === '#') return false;
  if (pathname === href) return true;
  return href !== '/' && pathname.startsWith(`${href}/`);
}

/**
 * Der längste passende Link gewinnt: auf `/fahrtenbuch/maengel` ist damit nur
 * „Mängel" markiert und nicht zusätzlich das „Fahrtenbuch".
 */
function findActive(
  directItems: DrawerLink[],
  groups: DrawerGroup[],
  firecallId: string | undefined,
  pathname: string,
): { key?: string; group?: string; text?: string } {
  let best: { key?: string; group?: string; text?: string } = {};
  let bestLength = -1;

  const consider = (item: DrawerLink, group?: string) => {
    const href = resolveHref(item, firecallId);
    if (!isActiveCandidate(pathname, href)) return;
    // Bei gleich langem Ziel gewinnt der erste Eintrag der Reihenfolge.
    if (href.length <= bestLength) return;
    bestLength = href.length;
    best = { key: itemKey(item.text, group), group, text: item.text };
  };

  directItems.forEach((item) => consider(item));
  groups.forEach((group) =>
    group.children.forEach((child) => consider(child, group.text)),
  );

  return best;
}

export default function AppDrawer({
  isOpen,
  setIsOpen,
}: {
  isOpen: boolean;
  setIsOpen: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  const toggleDrawer = useCallback(
    (event: React.KeyboardEvent | React.MouseEvent) => {
      if (
        event.type === 'keydown' &&
        ((event as React.KeyboardEvent).key === 'Tab' ||
          (event as React.KeyboardEvent).key === 'Shift')
      ) {
        return;
      }

      setIsOpen((prev) => !prev);
    },
    [setIsOpen],
  );
  const { directItems, groups, isVisible } = useDrawerItems();
  const firecallId = useFirecallId();
  const pathname = usePathname();
  const t = useTranslations('drawer');
  const menuFavorites = useMenuFavorites();
  const favoriteItems = resolveFavorites(
    menuFavorites.favorites,
    favoritableItemsById(groups),
    isVisible,
  );

  const active = findActive(directItems, groups, firecallId, pathname ?? '');
  const activeGroup = active.group;
  const documentTitle = buildDocumentTitle(active.text);

  // Tab-Titel aus dem aktiven Menüpunkt. Über die Metadaten von Next ginge
  // das nicht: Die Abschnitte eines Einsatzes wechseln per `pushState` ohne
  // Router (s. `common/firecallNavigation.ts`). Der Observer setzt den Titel
  // erneut, falls Next den `<title>` beim Seitenwechsel nachträglich ersetzt.
  useEffect(() => {
    const apply = () => {
      if (document.title !== documentTitle) document.title = documentTitle;
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.head, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    return () => observer.disconnect();
  }, [documentTitle]);

  // Der Aufklapp-Zustand wird zusammen mit der Gruppe gespeichert, für die er
  // gilt. Führt die aktuelle Seite in eine andere Gruppe, ist der gemerkte
  // Zustand ungültig und es gilt wieder „nur die aktive Gruppe offen".
  const [openState, setOpenState] = useState<{
    group?: string;
    open: Record<string, boolean>;
  }>({ open: {} });

  const openGroups =
    openState.group === activeGroup ? openState.open : defaultOpen(activeGroup);

  // Ohne useCallback: der React Compiler memoisiert selbst, und `activeGroup`
  // als Dependency kann er nicht als stabil nachweisen.
  const toggleGroup = (text: string) => {
    setOpenState((prev) => {
      const base =
        prev.group === activeGroup ? prev.open : defaultOpen(activeGroup);
      return { group: activeGroup, open: { ...base, [text]: !base[text] } };
    });
  };

  /**
   * `groupText` gesetzt: Punkt innerhalb einer Gruppe, eingerückt und mit
   * Stern. `favorite`: Eintrag im Favoritenblock — mit Stern, aber ohne
   * Markierung der aktiven Seite, die bleibt bei der Gruppe.
   */
  const renderLink = (
    item: DrawerLink,
    { groupText, favorite }: { groupText?: string; favorite?: boolean } = {},
  ) => {
    const withStar = menuFavorites.enabled && (favorite || !!groupText);
    // Platz für den Stern rechts. MUI rückt nur einen ListItemButton ein, der
    // direktes Kind des ListItem ist — hier liegt er im Link, deshalb von Hand.
    const sx = {
      ...(groupText ? { pl: 4 } : {}),
      ...(withStar ? { pr: 6 } : {}),
    };
    const key = favorite ? `favorite|${item.id}` : item.text;

    const button = item.onClick ? (
      <ListItemButton
        sx={sx}
        onClick={() => {
          item.onClick!();
          setIsOpen(false);
        }}
      >
        <ListItemIcon>{item.icon}</ListItemIcon>
        <ListItemText primary={item.text} />
      </ListItemButton>
    ) : (
      (() => {
        const selected =
          !favorite && active.key === itemKey(item.text, groupText);
        return (
          <FirecallLink href={resolveHref(item, firecallId)} passHref>
            <ListItemButton
              sx={sx}
              selected={selected}
              aria-current={selected ? 'page' : undefined}
              onClick={toggleDrawer}
            >
              <ListItemIcon>{item.icon}</ListItemIcon>
              <ListItemText primary={item.text} />
            </ListItemButton>
          </FirecallLink>
        );
      })()
    );

    if (!withStar) {
      return <React.Fragment key={key}>{button}</React.Fragment>;
    }

    const isFavorite = menuFavorites.isFavorite(item.id);
    const label = t(isFavorite ? 'removeFavorite' : 'addFavorite', {
      name: item.text,
    });
    return (
      <ListItem
        key={key}
        component="div"
        disablePadding
        sx={FAVORITE_TOGGLE_SX}
        secondaryAction={
          <IconButton
            edge="end"
            size="small"
            className={`favorite-toggle${isFavorite ? ' is-favorite' : ''}`}
            aria-label={label}
            aria-pressed={isFavorite}
            title={label}
            onClick={() => menuFavorites.toggle(item.id)}
            // Die Box schließt das Menü bei jedem Tastendruck; Enter und
            // Leertaste auf dem Stern sollen nur umschalten.
            onKeyDown={(event) => event.stopPropagation()}
          >
            {isFavorite ? (
              <StarIcon fontSize="small" color="warning" />
            ) : (
              <StarBorderIcon fontSize="small" />
            )}
          </IconButton>
        }
      >
        {button}
      </ListItem>
    );
  };

  return (
    <div>
      <Drawer anchor="left" open={isOpen} onClose={toggleDrawer}>
        <Box sx={{ width: 250 }} role="presentation" onKeyDown={toggleDrawer}>
          <List>
            {/* Karte, Details und Einsätze bleiben immer ganz oben, die
                Favoriten folgen darunter. */}
            {directItems.filter(isVisible).map((item) => renderLink(item))}

            <Divider sx={{ my: 1 }} />

            {favoriteItems.length > 0 && (
              <>
                <ListSubheader disableSticky>{t('favorites')}</ListSubheader>
                {favoriteItems.map((item) =>
                  renderLink(item, { favorite: true }),
                )}
                <Divider sx={{ my: 1 }} />
              </>
            )}

            {groups.map((group) => {
              const children = group.children.filter(isVisible);
              if (children.length === 0) return null;

              const open = !!openGroups[group.text];
              // Zugeklappt übernimmt der Gruppenkopf die Markierung, damit auch
              // dann sichtbar bleibt, wo man gerade steht.
              const marked = !open && activeGroup === group.text;

              return (
                <React.Fragment key={group.text}>
                  <ListItemButton
                    onClick={() => toggleGroup(group.text)}
                    selected={marked}
                    aria-current={marked ? true : undefined}
                  >
                    <ListItemIcon>{group.icon}</ListItemIcon>
                    <ListItemText primary={group.text} />
                    {open ? <ExpandLess /> : <ExpandMore />}
                  </ListItemButton>
                  <Collapse in={open} timeout="auto" unmountOnExit>
                    <List component="div" disablePadding>
                      {children.map((child) =>
                        renderLink(child, { groupText: group.text }),
                      )}
                    </List>
                  </Collapse>
                </React.Fragment>
              );
            })}
          </List>
        </Box>
      </Drawer>
    </div>
  );
}
