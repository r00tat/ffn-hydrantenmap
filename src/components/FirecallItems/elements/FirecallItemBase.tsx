'use client';
import { LABEL_NAME_KEY, resolveLabelFields } from '../../../common/labelFields';
import DirectionsIcon from '@mui/icons-material/Directions';
import EditIcon from '@mui/icons-material/Edit';
import IconButton from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import L, { Icon, IconOptions } from 'leaflet';
import { ReactNode } from 'react';
import { Popup } from 'react-leaflet';
import { formatTimestamp } from '../../../common/time-format';
import { SimpleMap } from '../../../common/types';
import { defaultPosition } from '../../../hooks/constants';
import { useMapEditable } from '../../../hooks/useMapEditor';
import {
  DataSchemaField,
  FIRECALL_ITEMS_COLLECTION_ID,
  FirecallItem,
} from '../../firebase/firestore';
import RestoreItemButton from '../RestoreItemButton';
import { leafletIcons } from '../icons';
import {
  FirecallItemMarkerDefault,
  MarkerRenderOptions,
} from './marker/FirecallItemDefault';
import React from 'react';

/**
 * Extra context passed to {@link FirecallItemBase.contextMenuItems} so an item
 * can offer location-aware actions (e.g. "add a point here" on an area/line at
 * the position that was right-clicked).
 */
export interface ItemContextMenuContext {
  /** Map position the context menu was opened at, if available. */
  latLng?: L.LatLng;
  firecallId: string;
  email?: string;
}

export function PopupNavigateButton({
  lat,
  lng,
}: {
  lat?: number;
  lng?: number;
}) {
  if (!lat || !lng) return null;
  const url = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  return (
    <Tooltip title="Navigation starten">
      <IconButton
        size="small"
        onClick={() => window.open(url, '_blank')}
        color="primary"
        // sx={{ float: 'right' }}
      >
        <DirectionsIcon fontSize="small" />
      </IconButton>
    </Tooltip>
  );
}

export interface FirecallItemPopupProps {
  children: ReactNode;
  onClick: () => void;
  lat?: number;
  lng?: number;
  /** Das Element des Popups — für „Wiederherstellen" im Verlauf. */
  item?: FirecallItem;
}

export function FirecallItemPopup({
  children,
  onClick,
  lat,
  lng,
  item,
}: FirecallItemPopupProps) {
  const editable = useMapEditable();
  return (
    <Popup>
      <PopupNavigateButton lat={lat} lng={lng} />
      {item && <RestoreItemButton item={item} />}
      {editable && (
        <IconButton
          sx={{ marginLeft: 'auto', float: 'right' }}
          onClick={onClick}
        >
          <EditIcon />
        </IconButton>
      )}
      {children}
    </Popup>
  );
}

export interface SelectOptions extends SimpleMap<string> {}

/**
 * base class for all firecall items
 */

export class FirecallItemBase {
  constructor(firecallItem?: FirecallItem) {
    // empty initializer
    ({
      id: this.id = '',
      name: this.name = '',
      beschreibung: this.beschreibung = '',
      lat: this.lat = defaultPosition.lat,
      lng: this.lng = defaultPosition.lng,
      type: this.type = 'fallback',
      original: this.original,
      datum: this.datum = '',
      rotation: this.rotation = '0',
      layer: this.layer = '',
      zIndex: this.zIndex = 0,
      deleted: this.deleted = false,
      updatedAt: this.updatedAt,
      updatedBy: this.updatedBy,
      creator: this.creator,
      created: this.created,
      alt: this.alt,
      draggable: this.draggable = true,
      fieldData: this.fieldData = {},
    } = firecallItem || {});
  }

  id?: string;
  name: string;
  beschreibung: string;
  lat: number;
  lng: number;
  alt?: number;
  type: string;
  updatedAt?: string;
  updatedBy?: string;

  deleted?: boolean;
  datum: string;
  editable?: boolean;
  original?: FirecallItem;
  rotation: string;
  layer: string;
  zIndex: number;
  creator?: string;
  created?: string;
  draggable: boolean;

  fieldData: Record<string, string | number | boolean>;

  _renderDataSchema?: DataSchemaField[];

  eventHandlers: L.LeafletEventHandlerFnMap = {};

  public copy(): FirecallItemBase {
    return Object.assign(new FirecallItemBase(this.data()), this);
  }

  public set(name: string, value: any): FirecallItemBase {
    return Object.assign(this, { [name]: value });
  }

  /**
   * prepare serialization
   * @returns serializable data to save in firestore
   */
  public data(): FirecallItem {
    return {
      id: this.id,
      lat: this.lat,
      lng: this.lng,
      alt: this.alt,
      name: this.name,
      beschreibung: this.beschreibung,
      type: this.type,
      datum: this.datum,
      rotation: this.rotation,
      layer: this.layer,
      zIndex: this.zIndex,
      creator: this.creator,
      created: this.created,
      updatedAt: this.updatedAt,
      updatedBy: this.updatedBy,
      ...(Object.keys(this.fieldData).length > 0
        ? { fieldData: this.fieldData }
        : {}),
    };
  }

  public filteredData(): FirecallItem {
    return Object.fromEntries(
      Object.entries(this.data()).filter(
        ([key, value]) => value !== undefined && value !== null && value !== '',
      ),
    ) as FirecallItem;
  }

  public markerName() {
    return 'Firecallitem';
  }

  /**
   * Die Farbe, die auf der Karte gilt, solange am Element keine gewählt ist.
   * Der Farbwähler zeigt sie als Platzhalter — als Wert gesetzt, landete sie
   * beim Speichern im Dokument und wäre von einer Wahl nicht mehr zu
   * unterscheiden (#836). Blau ist, was Leitungen und Flächen ohne Farbe
   * zeichnen.
   */
  public defaultColor(): string {
    return '#0000ff';
  }

  /**
   * Darf das Element über den Griff in der Karte gedreht werden? `true` nur bei
   * Typen, die die Drehung auch in `fields()` führen — bei allen anderen liegt
   * `rotation` zwar im Dokument, ist aber immer '0'.
   */
  public isRotatable(): boolean {
    return false;
  }

  public title(): string {
    return `${this.markerName()} ${this.name}`;
  }

  public info(): string {
    return `${this.beschreibung || ''}`;
  }

  public body(): ReactNode {
    return (
      <>
        {this.beschreibung && (
          <>
            {this.beschreibung.split('\n').map((s) => (
              <React.Fragment key={s}>
                {s}
                <br />
              </React.Fragment>
            ))}
          </>
        )}
        {this.lat &&
          this.lng &&
          this.lat !== defaultPosition.lat &&
          this.lng !== defaultPosition.lng && (
            <>
              Position: {Number.parseFloat('' + this.lat).toFixed(4)},
              {Number.parseFloat('' + this.lng).toFixed(4)}
              {this.alt && ` ${Math.round(this.alt)}m`}
              <br />
            </>
          )}
        {this.datum && (
          <>
            Zeitstempel: {formatTimestamp(this.datum)}
            <br />
          </>
        )}
        {this.formatFieldData() && (
          <>
            {this.formatFieldData()}
            <br />
          </>
        )}
      </>
    );
  }

  public dialogText(): ReactNode {
    return this.name || '';
  }

  public fields(): SimpleMap<string> {
    return {
      name: 'Bezeichnung',
      beschreibung: 'Beschreibung',
    };
  }

  public dateFields(): string[] {
    return ['datum'];
  }

  public fieldTypes(): SimpleMap<string> {
    return {
      beschreibung: 'textarea',
    };
  }

  public selectValues(): SimpleMap<SelectOptions> {
    return {};
  }

  public popupFn(): ReactNode {
    return this.name;
  }
  public titleFn(): string {
    return this.name;
  }
  public icon(_heatmapColor?: string): Icon<IconOptions> {
    return leafletIcons().fallback;
  }

  public static factory(): FirecallItemBase {
    return new FirecallItemBase();
  }

  public renderPopup(selectItem: (item: FirecallItem) => void): ReactNode {
    return (
      <FirecallItemPopup
        onClick={() => selectItem(this.data())}
        item={this.data()}
        lat={this.lat}
        lng={this.lng}
      >
        {this.popupFn()}
      </FirecallItemPopup>
    );
  }

  public renderMarker(
    selectItem: (item: FirecallItem) => void,
    options: MarkerRenderOptions = {},
  ): ReactNode {
    try {
      return (
        <FirecallItemMarkerDefault
          record={this}
          selectItem={selectItem}
          key={this.id}
          options={options}
        />
      );
    } catch (err) {
      console.error('failed to render marker', err, this.data());
      return <></>;
    }
  }

  public contextMenuItems(
    _onClose: () => void,
    _ctx?: ItemContextMenuContext,
  ): ReactNode {
    return null;
  }

  public get<T = any>(key: string): T {
    return (this as any)[key] as T;
  }

  public static isPolyline(): boolean {
    return false;
  }

  public static firebaseCollectionName(): string {
    return FIRECALL_ITEMS_COLLECTION_ID;
  }
  public addEventHandlers(handlers: L.LeafletEventHandlerFnMap) {
    this.eventHandlers = { ...this.eventHandlers, ...handlers };
    return this;
  }

  /**
   * Text of the permanent map label. `labelFields` comes from the layer. An
   * item without any data keeps its name; one whose selected fields are all
   * empty gets no label.
   */
  public labelText(labelFields?: readonly string[]): string {
    if (Object.keys(this.fieldData).length === 0) return this.name;
    const keys = resolveLabelFields(labelFields, this._renderDataSchema);
    return [
      keys.includes(LABEL_NAME_KEY) ? this.name : '',
      this.formatFieldData(keys),
    ]
      .filter(Boolean)
      .join(' | ');
  }

  /** The data fields as text, all of them or only those in `keys`. */
  public formatFieldData(keys?: readonly string[]): string {
    if (!this.fieldData || Object.keys(this.fieldData).length === 0) return '';
    if (!this._renderDataSchema || this._renderDataSchema.length === 0)
      return '';

    return this._renderDataSchema
      .filter(
        (f) =>
          (!keys || keys.includes(f.key)) &&
          this.fieldData[f.key] !== undefined &&
          this.fieldData[f.key] !== null,
      )
      .map((f) => {
        const val = this.fieldData[f.key];
        const display =
          typeof val === 'number' ? parseFloat(val.toFixed(3)) : val;
        return `${f.label}: ${display}${f.unit ? f.unit : ''}`;
      })
      .join(' | ');
  }
}
