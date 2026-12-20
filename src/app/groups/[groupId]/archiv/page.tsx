import GroupArchiveAdmin from '../../../../components/archive/GroupArchiveAdmin';

/**
 * Archivordner im Drive und Archivvermerke der Gruppe,
 * docs/einsatz-archiv.md.
 */
export default async function Page({
  params,
}: {
  params: Promise<{ groupId: string }>;
}) {
  const { groupId } = await params;
  return <GroupArchiveAdmin key={groupId} groupId={groupId} />;
}
