/**
 * Das Menü der Web-App als Auswahl für das Schnellstart-Widget der
 * Android-App (`QuickLaunchConfigActivity.kt`).
 *
 * Die Web-App schickt es an die App (`LaunchMenuSync`), weil nur sie weiß,
 * welche Punkte der angemeldete Benutzer sieht und in welcher Sprache. Neue
 * Menüpunkte erscheinen so ohne App-Update in der Auswahl. Die festen
 * Startaktionen (Assistent, Tagebucheintrag) bleiben in `launchTargets.ts`.
 */

/** Was von einem Menüpunkt gebraucht wird; `DrawerLink` erfüllt das. */
export interface MenuEntry {
  id: string;
  text: string;
  href: string;
  einsatzSection?: string;
  /**
   * Seite ohne Einsatz-ID für den Schnellstart, wenn `href` nicht dahin
   * führt — etwa weil das Menü ohne Einsatz bewusst zur Einsatzwahl springt.
   */
  launchPath?: string;
  onClick?: () => void;
  admin?: boolean;
}

export interface MenuGroup<T extends MenuEntry = MenuEntry> {
  id: string;
  text: string;
  children: T[];
}

export interface LaunchMenuItem {
  /** `menu:` + Kennung des Menüpunkts — getrennt von den Startaktionen. */
  id: string;
  label: string;
  path: string;
  /**
   * SVG-Pfaddaten des Menüsymbols im 24er-Raster (Material-Icons). Android
   * zeichnet sie selbst; ohne Pfad nimmt die App ein Ersatzsymbol.
   */
  iconPath?: string;
}

export interface LaunchMenuSection {
  title: string;
  items: LaunchMenuItem[];
}

export const LAUNCH_MENU_ID_PREFIX = 'menu:';

/** Punkte, die als Startziel keinen Sinn ergeben. */
const EXCLUDED_IDS = new Set(['login']);

/**
 * Pfad, den ein Startbildschirm-Symbol öffnet, oder `undefined`, wenn der
 * Menüpunkt keine eigene Seite hat.
 *
 * Die Seiten folgen selbst dem aktuellen Einsatz, deshalb der Pfad ohne
 * `/einsatz/<id>`. Die Karte liegt unter `/` und öffnet `/map`; wo `href`
 * nicht zur Seite des aktuellen Einsatzes führt (Details, Geräte im Einsatz),
 * gibt der Menüpunkt `launchPath` an.
 */
export function launchPathFor(item: MenuEntry): string | undefined {
  if (item.onClick || EXCLUDED_IDS.has(item.id)) return undefined;
  if (item.launchPath) return item.launchPath;
  if (!item.href.startsWith('/') || item.href.startsWith('//')) return undefined;
  if (item.href === '/') return item.einsatzSection === '' ? '/map' : undefined;
  return item.href;
}

export function buildLaunchMenu<T extends MenuEntry>({
  directTitle,
  directItems,
  groups,
  isVisible,
  iconPaths,
}: {
  /** Überschrift für die Punkte, die im Menü ohne Gruppe oben stehen. */
  directTitle: string;
  directItems: T[];
  groups: MenuGroup<T>[];
  isVisible: (item: T) => boolean;
  /** Pfaddaten je Menüpunkt-Kennung. */
  iconPaths: Record<string, string>;
}): LaunchMenuSection[] {
  const toItems = (entries: T[]): LaunchMenuItem[] =>
    entries.filter(isVisible).flatMap((entry): LaunchMenuItem[] => {
      const path = launchPathFor(entry);
      if (!path) return [];
      const iconPath = iconPaths[entry.id];
      return [
        {
          id: `${LAUNCH_MENU_ID_PREFIX}${entry.id}`,
          label: entry.text,
          path,
          ...(iconPath ? { iconPath } : {}),
        },
      ];
    });

  return [
    { title: directTitle, items: toItems(directItems) },
    ...groups.map((group) => ({ title: group.text, items: toItems(group.children) })),
  ].filter((section) => section.items.length > 0);
}
