/**
 * Verlauf von Linien, Leitungen und Flächen aus den Feldern am Element — ohne
 * Leaflet und ohne `'use client'`, damit auch der Server (Kartenausschnitt im
 * Bericht, `staticMap.ts`) genau den Verlauf zeichnet, den die Karte zeigt.
 */
import type { Connection, MultiPointItem } from '../components/firebase/firestore';
import {
  type RoutingProfile,
  routingProfile,
  routingSignature,
} from '../components/FirecallItems/elements/connection/routedPath';
import { latLngPosition, type LatLngPosition } from './geo';

/** Die gesetzten Punkte; ohne `positions` Start und Ziel. */
export const getConnectionPositions = (
  record: MultiPointItem
): LatLngPosition[] => {
  let p: LatLngPosition[] = [
    latLngPosition(record.lat, record.lng),
    [record.destLat, record.destLng],
  ];

  try {
    if (record.positions) {
      p = JSON.parse(record.positions);
    }
  } catch (err) {
    console.warn(`unable to parse positions ${err} ${record.positions}`);
  }
  return p;
};

/**
 * Elementtypen mit der Option. Die Leitung braucht sie für die Schlauchstrecke,
 * die Linie für eine Wegberechnung entlang der Straße. Eine Fläche hat keinen
 * Verlauf, den man routen könnte.
 */
const STREET_ROUTING_TYPES = ['connection', 'line'];

export const isStreetRoutingItem = (type?: string): boolean =>
  !!type && STREET_ROUTING_TYPES.includes(type);

/** `'true'`/`'false'` wie bei allen booleschen Feldern der Elemente. */
export const isStreetRoutingEnabled = (item: MultiPointItem): boolean =>
  (item as Connection).streetRouting === 'true';

/**
 * Das gewählte Profil. Die Leitung hat kein Feld dafür und bleibt damit beim
 * Fußgänger-Profil — ein Schlauch fährt nicht.
 */
export const itemRoutingProfile = (item: MultiPointItem): RoutingProfile =>
  routingProfile((item as Connection).routingProfile);

/** Die Signatur, für die eine gespeicherte Geometrie gelten muss. */
export const itemRoutingSignature = (item: MultiPointItem): string =>
  routingSignature(getConnectionPositions(item), itemRoutingProfile(item));

const parsePositions = (value?: string): LatLngPosition[] | undefined => {
  if (!value) return undefined;
  try {
    const positions = JSON.parse(value);
    return Array.isArray(positions) && positions.length > 1
      ? (positions as LatLngPosition[])
      : undefined;
  } catch (err) {
    console.warn(`unable to parse routed positions ${err} ${value}`);
    return undefined;
  }
};

/**
 * Der gespeicherte Straßenverlauf, sofern er zu den aktuellen Punkten gehört.
 * Sonst `undefined` — dann gilt die direkte Verbindung, bis das Routing
 * nachgezogen ist.
 */
export function routedPositions(
  item: MultiPointItem
): LatLngPosition[] | undefined {
  const connection = item as Connection;
  if (!isStreetRoutingEnabled(item)) return undefined;
  if (connection.routedFor !== itemRoutingSignature(item)) return undefined;
  return parsePositions(connection.routedPositions);
}

/** Der Verlauf, den die Karte zeichnet und dessen Länge angezeigt wird. */
export function connectionDisplayPositions(
  item: MultiPointItem
): LatLngPosition[] {
  return routedPositions(item) ?? getConnectionPositions(item);
}

