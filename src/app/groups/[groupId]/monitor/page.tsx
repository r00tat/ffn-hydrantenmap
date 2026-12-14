import MonitorLinksAdmin from '../../../../components/monitor/MonitorLinksAdmin';

/** Monitor-Links der Gruppe, docs/monitor-einbindung.md. */
export default async function Page({
  params,
}: {
  params: Promise<{ groupId: string }>;
}) {
  const { groupId } = await params;
  return <MonitorLinksAdmin key={groupId} groupId={groupId} />;
}
