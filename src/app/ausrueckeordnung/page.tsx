import type { NextPage } from 'next';
import DispatchOrderPage from '../../components/Personal/DispatchOrderPage';

/**
 * Seite „Ausrückeordnung": welche Fahrzeuge je Alarmstufe und überörtlich
 * ausrücken (docs/einteilung-vorschlag.md, „Ausrückeordnung").
 */
const Ausrueckeordnung: NextPage = () => {
  return <DispatchOrderPage />;
};

export default Ausrueckeordnung;
