import CrewFunktionenAdmin from '../../../../components/groups/CrewFunktionenAdmin';

/** Funktionen der Besatzung der Gruppe, docs/monitor-einbindung.md. */
export default async function Page({
  params,
}: {
  params: Promise<{ groupId: string }>;
}) {
  const { groupId } = await params;
  return <CrewFunktionenAdmin key={groupId} groupId={groupId} />;
}
