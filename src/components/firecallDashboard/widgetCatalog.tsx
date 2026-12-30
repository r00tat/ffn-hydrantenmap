'use client';

import type { ComponentType } from 'react';
import type { WidgetId } from '../../common/firecallDashboard';
import useAtemschutzEinsatzdaten from '../../hooks/useAtemschutzEinsatzdaten';
import { useFirecallFeature, useRouteEnabled } from '../../hooks/useFeature';
import useFirecallWriteAccess from '../../hooks/useFirecallWriteAccess';
import { useCan } from '../../hooks/usePermissions';
import { firecallAlarmIds, type Firecall } from '../firebase/firestore';
import type { WidgetProps } from './dashboardContext';
import AiAssistantWidget from './widgets/AiAssistantWidget';
import AlarmWidget from './widgets/AlarmWidget';
import BusinessLogWidget from './widgets/BusinessLogWidget';
import CrewWidget from './widgets/CrewWidget';
import DiaryWidget from './widgets/DiaryWidget';
import DispatchWidget from './widgets/DispatchWidget';
import DriveFilesWidget from './widgets/DriveFilesWidget';
import EquipmentWidget from './widgets/EquipmentWidget';
import FilesWidget from './widgets/FilesWidget';
import GasMeasurementWidget from './widgets/GasMeasurementWidget';
import HazmatSearchWidget from './widgets/HazmatSearchWidget';
import KostenersatzWidget from './widgets/KostenersatzWidget';
import LiveLocationsWidget from './widgets/LiveLocationsWidget';
import LocationsWidget from './widgets/LocationsWidget';
import MapWidget from './widgets/MapWidget';
import OfflineWidget from './widgets/OfflineWidget';
import OverviewWidget from './widgets/OverviewWidget';
import QuickLinksWidget from './widgets/QuickLinksWidget';
import RadiationMeasurementWidget from './widgets/RadiationMeasurementWidget';
import ReportWidget from './widgets/ReportWidget';
import RiskObjectsWidget from './widgets/RiskObjectsWidget';
import ScbaStagingWidget from './widgets/ScbaStagingWidget';
import ScbaWidget from './widgets/ScbaWidget';
import StrengthWidget from './widgets/StrengthWidget';
import TimesWidget from './widgets/TimesWidget';
import TrafficWidget from './widgets/TrafficWidget';
import TripLogWidget from './widgets/TripLogWidget';
import VehicleLookupWidget, { useVehicleLookup } from './widgets/VehicleLookupWidget';
import WaterLevelsWidget from './widgets/WaterLevelsWidget';
import WaterSupplyWidget from './widgets/WaterSupplyWidget';
import WeatherWidget from './widgets/WeatherWidget';

export interface WidgetDefinition {
  /** Key below `firecallDashboard.widgets`. */
  titleKey: Exclude<WidgetId, 'kostenersatz-section'> | 'kostenersatz';
  Content: ComponentType<WidgetProps>;
  /** Page with everything about it. */
  href?: (firecallId: string) => string;
}

const section = (name: string) => (firecallId: string) => `/einsatz/${firecallId}/${name}`;

export const WIDGETS: Record<WidgetId, WidgetDefinition> = {
  times: { titleKey: 'times', Content: TimesWidget },
  overview: { titleKey: 'overview', Content: OverviewWidget },
  alarm: { titleKey: 'alarm', Content: AlarmWidget },
  strength: { titleKey: 'strength', Content: StrengthWidget, href: section('einsatzmittel') },
  crew: { titleKey: 'crew', Content: CrewWidget, href: section('einteilung') },
  dispatch: { titleKey: 'dispatch', Content: DispatchWidget, href: section('einteilung') },
  scba: { titleKey: 'scba', Content: ScbaWidget, href: section('atemschutzueberwachung') },
  scbaStaging: {
    titleKey: 'scbaStaging',
    Content: ScbaStagingWidget,
    href: section('atemschutz'),
  },
  weather: { titleKey: 'weather', Content: WeatherWidget, href: () => '/wetter' },
  diary: { titleKey: 'diary', Content: DiaryWidget, href: section('tagebuch') },
  businessLog: {
    titleKey: 'businessLog',
    Content: BusinessLogWidget,
    href: section('geschaeftsbuch'),
  },
  locations: { titleKey: 'locations', Content: LocationsWidget, href: section('einsatzorte') },
  files: { titleKey: 'files', Content: FilesWidget },
  equipment: { titleKey: 'equipment', Content: EquipmentWidget, href: section('geraete') },
  tripLog: { titleKey: 'tripLog', Content: TripLogWidget, href: section('fahrtenbuch') },
  'kostenersatz-section': {
    titleKey: 'kostenersatz',
    Content: KostenersatzWidget,
    href: section('kostenersatz'),
  },
  map: { titleKey: 'map', Content: MapWidget, href: (firecallId) => `/einsatz/${firecallId}` },
  quickLinks: { titleKey: 'quickLinks', Content: QuickLinksWidget },
  offline: { titleKey: 'offline', Content: OfflineWidget },
  driveFiles: { titleKey: 'driveFiles', Content: DriveFilesWidget },
  gasMeasurement: {
    titleKey: 'gasMeasurement',
    Content: GasMeasurementWidget,
    href: section('schadstoff/gasmessung'),
  },
  radiationMeasurement: {
    titleKey: 'radiationMeasurement',
    Content: RadiationMeasurementWidget,
    href: section('schadstoff/dosimetrie'),
  },
  riskObjects: {
    titleKey: 'riskObjects',
    Content: RiskObjectsWidget,
    href: () => '/risikoobjekte',
  },
  aiAssistant: { titleKey: 'aiAssistant', Content: AiAssistantWidget, href: () => '/ai' },
  waterLevels: { titleKey: 'waterLevels', Content: WaterLevelsWidget, href: section('hochwasser') },
  waterSupply: {
    titleKey: 'waterSupply',
    Content: WaterSupplyWidget,
    href: section('loeschwasserversorgung'),
  },
  traffic: { titleKey: 'traffic', Content: TrafficWidget },
  hazmatSearch: {
    titleKey: 'hazmatSearch',
    Content: HazmatSearchWidget,
    href: section('schadstoff/datenbank'),
  },
  // Two pages, the widget links to the one in use.
  vehicleLookup: { titleKey: 'vehicleLookup', Content: VehicleLookupWidget },
  liveLocations: {
    titleKey: 'liveLocations',
    Content: LiveLocationsWidget,
    href: (firecallId) => `/einsatz/${firecallId}`,
  },
  report: { titleKey: 'report', Content: ReportWidget, href: section('print') },
};

/**
 * Which widgets make sense for this firecall and user. A stored layout keeps
 * the others, they are only not displayed.
 */
export function useWidgetAvailability(
  firecall: Firecall & { id: string },
): (id: WidgetId) => boolean {
  const scba = useFirecallFeature('atemschutz');
  const businessLog = useFirecallFeature('geschaeftsbuch');
  const equipment = useFirecallFeature('geraete');
  const tripLog = useFirecallFeature('fahrtenbuch');
  const kostenersatz = useFirecallFeature('kostenersatz');
  const hazmat = useFirecallFeature('schadstoff');
  const riskObjects = useFirecallFeature('risikoobjekte');
  const ai = useFirecallFeature('ki');
  const floods = useFirecallFeature('hochwasser');
  const waterSupply = useFirecallFeature('loeschwasser');
  const isRouteEnabled = useRouteEnabled();
  const vehicleLookup = useVehicleLookup();
  const canWrite = useFirecallWriteAccess();
  // The rules only let it be read with the permission in the firecall's group.
  const canKostenersatz = useCan(firecall.group, 'kostenersatz.use');
  // Module switched off with teams on the way: they have to be finished.
  const { trupps } = useAtemschutzEinsatzdaten(scba ? undefined : firecall.id);

  const hasGroup = !!firecall.group;
  const hasPosition = typeof firecall.lat === 'number' && typeof firecall.lng === 'number';
  const conditions: Partial<Record<WidgetId, boolean>> = {
    alarm: hasGroup && firecallAlarmIds(firecall).length > 0,
    dispatch: isRouteEnabled(section('einteilung')(firecall.id)),
    scba: scba || trupps.aktuell.length > 0,
    scbaStaging: scba,
    weather: hasPosition,
    businessLog,
    equipment: hasGroup && equipment,
    tripLog: hasGroup && tripLog,
    'kostenersatz-section': canKostenersatz && kostenersatz,
    // The Drive folder belongs to the group.
    driveFiles: hasGroup,
    gasMeasurement: hazmat,
    radiationMeasurement: hazmat,
    riskObjects,
    // It creates and changes elements.
    aiAssistant: ai && canWrite,
    waterLevels: hasPosition && floods,
    waterSupply: hasPosition && waterSupply,
    traffic: hasPosition,
    hazmatSearch: hazmat,
    vehicleLookup: vehicleLookup.licensePlate || vehicleLookup.rescueSheets,
  };
  return (id) => conditions[id] ?? true;
}
