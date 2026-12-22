'use client';

import Container from '@mui/material/Container';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { isTenantGroupId } from '../../common/tenantGroups';
import { useCan } from '../../hooks/usePermissions';

/** Unterseiten einer Gruppe, in der Reihenfolge der Reiter. */
export const GROUP_SECTIONS = ['', 'funktionen', 'monitor', 'standort', 'archiv'] as const;
export type GroupSection = (typeof GROUP_SECTIONS)[number];

const LABEL_KEYS = {
  '': 'overview',
  funktionen: 'funktionen',
  monitor: 'monitor',
  standort: 'standort',
  archiv: 'archiv',
} as const satisfies Record<GroupSection, string>;

/** Abschnitt aus dem Pfad `/groups/<id>/<abschnitt>`; unbekannt zählt als Übersicht. */
export function sectionFromPath(pathname: string | null, groupId: string): GroupSection {
  const base = `/groups/${encodeURIComponent(groupId)}`;
  const rest = (pathname ?? '').startsWith(base) ? (pathname ?? '').slice(base.length) : '';
  const first = rest.split('/').filter(Boolean)[0] ?? '';
  return (GROUP_SECTIONS as readonly string[]).includes(first) ? (first as GroupSection) : '';
}

/**
 * Reiter der Gruppenverwaltung: Mitglieder, Funktionen, Monitor, Standort und Archiv als
 * Teile einer Seite statt als Knöpfe im Kopf der Gruppe. Jeder Reiter bleibt
 * eine eigene Adresse, damit Lesezeichen und Links aus der Doku weiter gehen.
 * Die Unterseiten verlangen `gruppe.manage`; ohne das Recht — und bei
 * Pseudo-Gruppen — gibt es nur die Übersicht und damit keine Reiter.
 */
export default function GroupTabs({ groupId }: { groupId: string }) {
  const t = useTranslations('groupTabs');
  const pathname = usePathname();
  const canManage = useCan(groupId, 'gruppe.manage');
  if (!canManage || !isTenantGroupId(groupId)) return null;

  const base = `/groups/${encodeURIComponent(groupId)}`;
  return (
    <Container maxWidth="xl" sx={{ pt: 2 }}>
      <Tabs
        value={sectionFromPath(pathname, groupId)}
        variant="scrollable"
        allowScrollButtonsMobile
        aria-label={t('label')}
        sx={{ borderBottom: 1, borderColor: 'divider' }}
      >
        {GROUP_SECTIONS.map((section) => (
          <Tab
            key={section || 'overview'}
            value={section}
            label={t(LABEL_KEYS[section])}
            component={Link}
            href={section ? `${base}/${section}` : base}
            className={`t-group-tab-${section || 'overview'}`}
          />
        ))}
      </Tabs>
    </Container>
  );
}
