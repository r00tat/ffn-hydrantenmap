import type { Metadata } from 'next';
import InvitationPage from '../../../components/invitation/InvitationPage';

export const metadata: Metadata = {
  title: 'Einladung',
  // The token in the address is the secret of the link.
  robots: { index: false, follow: false },
  referrer: 'strict-origin',
};

/** Page behind an invitation into a group, docs/berechtigungen.md. */
export default async function Page({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <InvitationPage key={token} token={token} />;
}
