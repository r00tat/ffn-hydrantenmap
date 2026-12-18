import type { NextPage } from 'next';
import GeraeteEinsatzSection from '../../components/Geraete/einsatz/GeraeteEinsatzSection';

/**
 * Geräte und Material des aktuellen Einsatzes ohne Einsatz-ID in der Adresse —
 * Ziel des Schnellstart-Widgets. `/geraete` ist das Lager der Gruppe, deshalb
 * ein eigener Pfad (siehe `launchPathFor` in common/launchMenu.ts).
 */
const EinsatzGeraetePage: NextPage = () => {
  return <GeraeteEinsatzSection />;
};

export default EinsatzGeraetePage;
