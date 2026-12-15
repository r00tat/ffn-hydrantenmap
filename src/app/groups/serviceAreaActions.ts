'use server';
import 'server-only';

import {
  MAX_POLYGON_POINTS,
  outerRingFromGeoJson,
  sanitizeServiceArea,
  thinPolygon,
  type Position,
  type ServiceArea,
} from '../../common/crewProposal/serviceArea';
import { GROUP_COLLECTION_ID } from '../../components/firebase/firestore';
import { firestore } from '../../server/firebase/admin';
import { actionPermissionRequired } from './permissionGuard';

export interface ServiceAreaActionResult {
  success: boolean;
  error?: string;
}

/**
 * Einsatzgebiet der Gruppe speichern: Polygon und Umkreis um das
 * Feuerwehrhaus (docs/einteilung-vorschlag.md, „Ausrückeordnung"). Steht am
 * Gruppendokument neben dem Standort und verlangt wie dieser `gruppe.manage`.
 * Ohne Angaben `null` — wie beim Standort „bewusst zurückgesetzt".
 */
export async function saveGroupServiceArea(request: {
  groupId: string;
  area: ServiceArea;
}): Promise<ServiceAreaActionResult> {
  try {
    const { groupId } = request;
    const session = await actionPermissionRequired(groupId, 'gruppe.manage');
    await firestore
      .collection(GROUP_COLLECTION_ID)
      .doc(groupId)
      .set(
        {
          einsatzgebiet: sanitizeServiceArea(request.area) ?? null,
          updatedAt: new Date().toISOString(),
          updatedBy: session.user.id,
        },
        { merge: true },
      );
    return { success: true };
  } catch (err) {
    console.error('saveGroupServiceArea failed', err);
    return { success: false, error: 'saveFailed' };
  }
}

export interface BoundaryCandidate {
  /** Anzeigename aus OSM, z. B. „Neusiedl am See, Bezirk Neusiedl am See, …". */
  name: string;
  /** Art laut OSM, z. B. `administrative` oder `village`. */
  kind: string;
  polygon: Position[];
}

/**
 * Vereinfachungsschwelle für Nominatim in Grad (rund 20 m): Die Grenze
 * kommt schon gekürzt an, statt mit Tausenden Punkten.
 */
const POLYGON_THRESHOLD = '0.0002';

/**
 * Gemeindegrenze aus OpenStreetMap als Vorlage für das Einsatzgebiet.
 * Fragt Nominatim nach Flächen zu einem Ortsnamen und liefert die Treffer
 * mit Fläche zur Auswahl; gespeichert wird erst über `saveGroupServiceArea`.
 * Über den Server, wie die übrige Adresssuche: Nominatim verlangt einen
 * eigenen User-Agent.
 */
export async function findMunicipalityBoundaries(request: {
  groupId: string;
  query: string;
}): Promise<{ success: boolean; candidates?: BoundaryCandidate[]; error?: string }> {
  try {
    await actionPermissionRequired(request.groupId, 'gruppe.manage');
    const query = request.query.trim();
    if (!query) return { success: true, candidates: [] };
    const uri = `https://nominatim.openstreetmap.org/search?${new URLSearchParams({
      q: query,
      format: 'jsonv2',
      countrycodes: 'at',
      polygon_geojson: '1',
      polygon_threshold: POLYGON_THRESHOLD,
      limit: '8',
    })}`;
    const response = await fetch(uri, {
      headers: { 'User-Agent': 'Einsatzkarte https://einsatz.ffnd.at', Accept: 'application/json' },
    });
    if (response.status !== 200) {
      console.error('findMunicipalityBoundaries failed', response.status, await response.text());
      return { success: false, error: 'searchFailed' };
    }
    const places = (await response.json()) as {
      display_name?: string;
      type?: string;
      geojson?: unknown;
    }[];
    const candidates = places.flatMap((place) => {
      const ring = outerRingFromGeoJson(place.geojson);
      return ring && ring.length >= 3
        ? [
            {
              name: place.display_name ?? query,
              kind: place.type ?? '',
              polygon: thinPolygon(ring, MAX_POLYGON_POINTS),
            },
          ]
        : [];
    });
    return { success: true, candidates };
  } catch (err) {
    console.error('findMunicipalityBoundaries failed', err);
    return { success: false, error: 'searchFailed' };
  }
}
