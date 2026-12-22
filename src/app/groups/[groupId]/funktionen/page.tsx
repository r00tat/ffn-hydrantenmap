import GroupFeaturesAdmin from '../../../../components/groups/GroupFeaturesAdmin';

/** Modules the group uses, docs/gruppen-funktionen.md. */
export default async function Page({
  params,
}: {
  params: Promise<{ groupId: string }>;
}) {
  const { groupId } = await params;
  return <GroupFeaturesAdmin key={groupId} groupId={groupId} />;
}
