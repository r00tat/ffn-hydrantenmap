import GroupLocationAdmin from '../../../../components/groups/GroupLocationAdmin';

/**
 * Eigene Feuerwehr, Standort und Einsatzgebiet der Gruppe,
 * docs/einteilung-vorschlag.md (Ausrückeordnung).
 */
export default async function Page({
  params,
}: {
  params: Promise<{ groupId: string }>;
}) {
  const { groupId } = await params;
  return <GroupLocationAdmin key={groupId} groupId={groupId} />;
}
