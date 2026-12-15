'use client';

import { useRouter } from 'next/navigation';
import useFahrtenbuchGroup from '../../hooks/useFahrtenbuchGroup';
import GroupSwitcher from '../groups/GroupSwitcher';

/**
 * Gruppenauswahl der Monitor-Verwaltung und der Funktionen der Besatzung. Die
 * Gruppe steht hier im Pfad (`/groups/<id>/<section>`), deshalb navigiert die
 * Auswahl, statt nur einen
 * Zustand zu setzen; gemerkt wird sie wie auf den anderen Gruppenseiten
 * (`useFahrtenbuchGroup`). Zur Auswahl stehen die Gruppen mit `gruppe.manage`.
 */
export default function MonitorGroupSwitcher({
  groupId,
  section = 'monitor',
}: {
  groupId: string;
  section?: 'monitor' | 'funktionen' | 'standort';
}) {
  const router = useRouter();
  const { groups, setGroupId } = useFahrtenbuchGroup('gruppe.manage');

  return (
    <GroupSwitcher
      groups={groups}
      value={groupId}
      onChange={(id) => {
        setGroupId(id);
        router.push(`/groups/${encodeURIComponent(id)}/${section}`);
      }}
    />
  );
}
