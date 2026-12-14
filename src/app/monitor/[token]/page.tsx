import type { Metadata } from 'next';
import MonitorPage from '../../../components/monitor/MonitorPage';

export const metadata: Metadata = {
  title: 'Monitor',
  // Der Token in der Adresse ist das Geheimnis des Links.
  robots: { index: false, follow: false },
  // Nur die Origin, nie den Pfad mit dem Token. Ganz ohne Referer lehnen die
  // OpenStreetMap-Kachelserver mit 403 ab (Tile Usage Policy).
  referrer: 'strict-origin',
};

/**
 * Monitor-Ansicht für einen Bildschirm im Feuerwehrhaus, eingebettet ins
 * BlaulichtSMS-Dashboard (docs/monitor-einbindung.md). Öffentliche Route: Den
 * Zugang prüft die Sitzung über den Token, nicht NextAuth.
 */
export default async function Page({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <MonitorPage token={token} />;
}
