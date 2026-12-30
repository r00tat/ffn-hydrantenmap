'use client';

import { useEffect, useMemo } from 'react';
import { CircleMarker, useMap } from 'react-leaflet';
import { useTimelineState } from '../../hooks/timeline/TimelineContext';

/** Marks on the map what the current step of the replay changed. */
export default function TimelineHighlight() {
  const map = useMap();
  const state = useTimelineState();
  const step = state?.step;
  const documents = state?.documents;

  const positions = useMemo(() => {
    if (!step || !documents) return [];
    const ids = new Set(step.ids);
    return [...documents.item, ...documents.location].flatMap((doc) => {
      if (!ids.has(doc.id)) return [];
      const lat = Number(doc.lat);
      const lng = Number(doc.lng);
      return lat && lng ? [{ id: doc.id, lat, lng }] : [];
    });
  }, [step, documents]);

  useEffect(() => {
    // Follow only what cannot be seen, the map stays still otherwise.
    const bounds = map.getBounds();
    if (positions.length > 0 && !positions.some((p) => bounds.contains(p))) {
      map.panTo(positions[0]);
    }
  }, [map, positions]);

  return positions.map(({ id, lat, lng }) => (
    <CircleMarker
      key={id}
      center={[lat, lng]}
      radius={26}
      interactive={false}
      pathOptions={{ color: '#ed6c02', weight: 4, fillOpacity: 0.15 }}
    />
  ));
}
