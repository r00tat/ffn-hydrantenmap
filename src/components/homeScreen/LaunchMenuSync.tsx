'use client';

import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useRef } from 'react';
import {
  buildLaunchMenu,
  type MenuEntry,
  type MenuGroup,
} from '../../common/launchMenu';
import { isHomeScreenAvailable, updateLaunchMenu } from '../../lib/nativeHomeScreen';
import { useDrawerItems } from '../site/drawerItems';

type IconEntry = MenuEntry & { icon: ReactNode };
type IconGroup = MenuGroup<IconEntry>;

interface LaunchMenuSenderProps {
  directTitle: string;
  directItems: IconEntry[];
  groups: IconGroup[];
  isVisible: (item: IconEntry) => boolean;
}

/** Pfaddaten aller `<path>` eines gerenderten Symbols, zu einem Pfad verbunden. */
function readIconPaths(container: HTMLElement): Record<string, string> {
  const paths: Record<string, string> = {};
  container.querySelectorAll<HTMLElement>('[data-launch-icon]').forEach((holder) => {
    const id = holder.dataset.launchIcon;
    const d = [...holder.querySelectorAll('path')]
      .map((path) => path.getAttribute('d'))
      .filter(Boolean)
      .join(' ');
    if (id && d) paths[id] = d;
  });
  return paths;
}

/**
 * Rendert die Menüsymbole unsichtbar, liest ihre SVG-Pfade und schickt das
 * Menü an die App — nur wenn es sich geändert hat.
 *
 * Die Symbole sind React-Komponenten (MUI, mdi); ihre Pfaddaten kommen am
 * einfachsten aus dem DOM, das sie ohnehin erzeugen.
 */
export function LaunchMenuSender({
  directTitle,
  directItems,
  groups,
  isVisible,
}: LaunchMenuSenderProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const lastSent = useRef<string>('');
  const entries = [...directItems, ...groups.flatMap((group) => group.children)].filter(
    isVisible,
  );

  // Ohne Abhängigkeiten: Die Listen entstehen bei jedem Rendern neu, der
  // Vergleich mit dem zuletzt Gesendeten verhindert doppelte Aufrufe.
  useEffect(() => {
    if (!containerRef.current) return;
    const sections = buildLaunchMenu({
      directTitle,
      directItems,
      groups,
      isVisible,
      iconPaths: readIconPaths(containerRef.current),
    });
    const serialized = JSON.stringify(sections);
    if (serialized === lastSent.current) return;
    lastSent.current = serialized;
    updateLaunchMenu(sections).catch((error: unknown) => {
      // Ältere App ohne diese Methode: Die Auswahl bleibt bei den festen Zielen.
      lastSent.current = '';
      console.warn('Menü für den Schnellstart konnte nicht übergeben werden', error);
    });
  });

  return (
    <div ref={containerRef} hidden aria-hidden>
      {entries.map((entry) => (
        <span key={entry.id} data-launch-icon={entry.id}>
          {entry.icon}
        </span>
      ))}
    </div>
  );
}

function DrawerMenuSender() {
  const { directItems, groups, isVisible } = useDrawerItems();
  const t = useTranslations('homeScreen');
  return (
    <LaunchMenuSender
      directTitle={t('menuDirect')}
      directItems={directItems}
      groups={groups}
      isVisible={isVisible}
    />
  );
}

/**
 * Hält die Auswahl des Schnellstart-Widgets auf dem Stand des Menüs: nur die
 * Punkte, die der Benutzer sieht, in seiner Sprache (siehe
 * `common/launchMenu.ts`). Im Browser und ohne Plugin rendert es nichts.
 *
 * Nur im Client geladen (`dynamic` mit `ssr: false` in `AppProviders`), daher
 * die Prüfung direkt beim Rendern.
 */
export default function LaunchMenuSync() {
  return isHomeScreenAvailable() ? <DrawerMenuSender /> : null;
}
