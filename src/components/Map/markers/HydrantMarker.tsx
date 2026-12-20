import L from 'leaflet';
import { hydrantIconSpec } from '../../../common/mapIcons';
import { leafletIcon } from '../../FirecallItems/icons';
import { ReactNode } from 'react';
import { Marker, Popup } from 'react-leaflet';
import { HydrantenRecord } from '../../../common/gis-objects';
import useMapEditor from '../../../hooks/useMapEditor';
import { HydrantenItem } from '../../firebase/firestore';
import { PopupNavigateButton } from '../../FirecallItems/elements/FirecallItemBase';

export interface HydrantenMarkerProps {
  hydrant: HydrantenRecord;
  children?: ReactNode;
}

const hydrantIcons = new Map<string, L.Icon>();

/** Ein Leaflet-Symbol je Bild, aus `hydrantIconSpec` (auch im Bericht genutzt). */
export const hydrantIconFn = (gisObj: HydrantenRecord) => {
  const spec = hydrantIconSpec(gisObj);
  let icon = hydrantIcons.get(spec.url);
  if (!icon) {
    icon = leafletIcon(spec);
    hydrantIcons.set(spec.url, icon);
  }
  return icon;
};

export default function HydrantMarker({
  hydrant,
  children,
}: HydrantenMarkerProps) {
  const { selectFirecallItem } = useMapEditor();
  return (
    <Marker
      position={[hydrant.lat, hydrant.lng]}
      title={hydrant.name}
      key={hydrant.name}
      icon={hydrantIconFn(hydrant)}
      eventHandlers={{
        click: () => {
          selectFirecallItem({
            ...hydrant,
            editable: false,
            type: 'hydrant',
          } as unknown as HydrantenItem);
        },
      }}
    >
      <Popup>
        <PopupNavigateButton lat={hydrant.lat} lng={hydrant.lng} />
        <b>
          {hydrant.ortschaft} {hydrant.name}
          <br />
          {hydrant.leistung ? hydrant.leistung + ' l/min ' : ''} (
          {hydrant.dimension}mm)
        </b>
        {hydrant.adresse && (
          <>
            <br />
            {hydrant.adresse}
          </>
        )}
        <br />
        dynamisch: {hydrant.dynamischer_druck} bar
        <br />
        statisch: {hydrant.statischer_druck} bar
        {hydrant.fuellhydrant?.toLowerCase() === 'ja' && (
          <>
            <br />
            Füllhydrant
          </>
        )}
        {hydrant.leitungsart && (
          <>
            <br />
            {hydrant.leitungsart}
          </>
        )}
      </Popup>
      {children}
    </Marker>
  );
}
