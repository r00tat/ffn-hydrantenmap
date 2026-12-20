import L from 'leaflet';
import { MAP_ICONS, type MapIconSpec } from '../../common/mapIcons';

export interface IconMap {
  [key: string]: L.Icon;
}
export const allIcons: IconMap = {};
let initialized = false;

/**
 * Leaflet-Symbol aus der gemeinsamen Beschreibung in `common/mapIcons.ts` —
 * dieselbe nimmt der Kartenausschnitt im Bericht.
 */
export function leafletIcon(spec: MapIconSpec): L.Icon {
  return L.icon({
    iconUrl: spec.url,
    iconSize: spec.size,
    ...(spec.anchor ? { iconAnchor: spec.anchor } : {}),
    ...(spec.popupAnchor ? { popupAnchor: spec.popupAnchor } : {}),
  });
}

export const leafletIcons = (): IconMap => {
  if (initialized) {
    return allIcons;
  }
  for (const [key, spec] of Object.entries(MAP_ICONS)) {
    allIcons[key] = leafletIcon(spec as MapIconSpec);
  }
  initialized = true;
  return allIcons;
};
