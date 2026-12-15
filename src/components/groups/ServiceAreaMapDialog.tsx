'use client';

import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Typography from '@mui/material/Typography';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import {
  Circle,
  CircleMarker,
  MapContainer,
  Marker,
  Polygon,
  TileLayer,
  useMapEvents,
} from 'react-leaflet';
import { insertOnNearestEdge, type Position } from '../../common/crewProposal/serviceArea';
import { availableLayers } from '../Map/tiles';

const vertexIcon = L.divIcon({
  className: '',
  html: '<div style="width:14px;height:14px;border-radius:50%;background:#1976d2;border:2px solid #fff;box-shadow:0 0 2px #000"></div>',
  iconSize: [14, 14],
  iconAnchor: [7, 7],
});

function ClickToAdd({ onAdd }: { onAdd: (point: Position) => void }) {
  useMapEvents({ click: (e) => onAdd({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

/**
 * Einsatzgebiet auf der Karte zeichnen: Klick auf die Karte hängt einen
 * Eckpunkt an, Klick auf eine Kante setzt ihn dort ein, Klick auf einen
 * Eckpunkt entfernt ihn, Ziehen verschiebt ihn. Zur Orientierung stehen
 * Feuerwehrhaus und der Umkreis, der ohne Polygon gilt, mit auf der Karte.
 */
export default function ServiceAreaMapDialog({
  open,
  initial,
  station,
  radiusM,
  onClose,
  onConfirm,
}: {
  open: boolean;
  initial: readonly Position[];
  station: Position;
  radiusM: number;
  onClose: () => void;
  onConfirm: (polygon: Position[]) => void;
}) {
  const t = useTranslations('groupLocation');
  const [points, setPoints] = useState<Position[]>(() => [...initial]);
  // Jede Änderung ist rückgängig zu machen — auch ein versehentlich
  // weggeklickter Punkt.
  const [undoStack, setUndoStack] = useState<Position[][]>([]);
  const change = (next: Position[]) => {
    setUndoStack((stack) => [...stack, points]);
    setPoints(next);
  };
  const undo = () => {
    setPoints(undoStack[undoStack.length - 1] ?? points);
    setUndoStack((stack) => stack.slice(0, -1));
  };
  const base = Object.values(availableLayers)[0];

  return (
    <Dialog open={open} onClose={onClose} maxWidth="lg" fullWidth>
      <DialogTitle>{t('mapTitle')}</DialogTitle>
      <DialogContent sx={{ height: '70vh', p: 0, display: 'flex', flexDirection: 'column' }}>
        <Typography variant="body2" color="text.secondary" sx={{ px: 3, py: 1 }}>
          {t('mapHint')}
        </Typography>
        <MapContainer
          {...(initial.length >= 3
            ? { bounds: L.latLngBounds(initial.map((p) => [p.lat, p.lng])).pad(0.1) }
            : { center: [station.lat, station.lng] as [number, number], zoom: 13 })}
          style={{ flex: 1, width: '100%' }}
        >
          <TileLayer
            attribution={base.options.attribution}
            url={base.url}
            maxZoom={base.options.maxZoom}
            maxNativeZoom={base.options.maxNativeZoom}
            subdomains={base.options.subdomains}
          />
          <ClickToAdd onAdd={(point) => change([...points, point])} />
          <CircleMarker center={[station.lat, station.lng]} radius={6} pathOptions={{ color: '#c62828' }} />
          {points.length < 3 && (
            <Circle
              center={[station.lat, station.lng]}
              radius={radiusM}
              pathOptions={{ color: '#c62828', dashArray: '6 6', fill: false }}
            />
          )}
          {points.length >= 2 && (
            <Polygon
              positions={points.map((p) => [p.lat, p.lng] as [number, number])}
              // Ein Klick auf die Fläche setzt einen Punkt in die nächste
              // Kante ein und soll nicht zusätzlich als Klick auf die Karte
              // einen Punkt anhängen.
              pathOptions={{ bubblingMouseEvents: false }}
              eventHandlers={{
                click: (e) =>
                  change(insertOnNearestEdge(points, { lat: e.latlng.lat, lng: e.latlng.lng })),
              }}
            />
          )}
          {points.map((point, index) => (
            <Marker
              key={index}
              position={[point.lat, point.lng]}
              icon={vertexIcon}
              draggable
              eventHandlers={{
                click: () => change(points.filter((_, i) => i !== index)),
                dragend: (e) => {
                  const { lat, lng } = (e.target as L.Marker).getLatLng();
                  change(points.map((p, i) => (i === index ? { lat, lng } : p)));
                },
              }}
            />
          ))}
        </MapContainer>
      </DialogContent>
      <DialogActions>
        <Button onClick={undo} disabled={!undoStack.length}>
          {t('mapUndo')}
        </Button>
        <Button onClick={() => change([])} disabled={!points.length}>
          {t('mapClear')}
        </Button>
        <Button onClick={onClose}>{t('cancel')}</Button>
        <Button
          variant="contained"
          onClick={() => onConfirm(points)}
          disabled={points.length > 0 && points.length < 3}
        >
          {t('mapApply')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
