import type { NextPage } from 'next';
import EinsatzDetails from '../../components/pages/EinsatzDetails';

/**
 * Details des aktuellen Einsatzes ohne Einsatz-ID in der Adresse — Ziel des
 * Schnellstart-Widgets (siehe `launchPathFor` in common/launchMenu.ts).
 */
const DetailsPage: NextPage = () => {
  return <EinsatzDetails />;
};

export default DetailsPage;
