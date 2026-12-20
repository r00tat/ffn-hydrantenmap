import GroupTabs from '../../../components/groups/GroupTabs';

/** Reiter über allen Seiten einer Gruppe, siehe GroupTabs. */
export default async function Layout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ groupId: string }>;
}) {
  const { groupId } = await params;
  return (
    <>
      <GroupTabs groupId={groupId} />
      {children}
    </>
  );
}
