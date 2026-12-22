import type { Icon, IconOptions } from 'leaflet';
import { SimpleMap } from '../../../common/types';
import {
  DataSchemaField,
  FirecallLayer,
  HeatmapConfig,
} from '../../firebase/firestore';
import { FirecallItemBase, SelectOptions } from './FirecallItemBase';
import { leafletIcons } from '../icons';

export class FirecallItemLayer extends FirecallItemBase {
  grouped?: string;
  showSummary?: string;
  summaryPosition?: string;
  clusterMode?: string;
  showLabels?: string;
  labelFields?: string[];
  defaultVisible?: string;
  dataSchema: DataSchemaField[];
  heatmapConfig?: HeatmapConfig;
  // Not editable here, but saving replaces the document: what is missing in
  // data() would be lost, and the layer could not be recorded into any more.
  layerType?: FirecallLayer['layerType'];
  sampleRate?: FirecallLayer['sampleRate'];

  public constructor(firecallItem?: FirecallLayer) {
    super({
      ...(firecallItem || { name: '' }),
      type: 'layer',
    } as FirecallItemLayer);
    this.type = 'layer';
    ({ grouped: this.grouped = '' } = firecallItem || {});
    // Backward compat: derive summaryPosition from old showSummary if not set
    if (firecallItem?.summaryPosition !== undefined) {
      this.summaryPosition = firecallItem.summaryPosition || 'off';
    } else {
      const showSummary = firecallItem?.showSummary ?? 'true';
      this.summaryPosition = showSummary === 'true' ? 'right' : 'off';
    }
    this.clusterMode = firecallItem?.clusterMode || 'normal';
    this.showLabels = firecallItem?.showLabels ?? 'true';
    this.defaultVisible = firecallItem?.defaultVisible ?? 'true';
    this.dataSchema = firecallItem?.dataSchema ?? [];
    this.heatmapConfig = firecallItem?.heatmapConfig;
    this.labelFields = firecallItem?.labelFields;
    this.layerType = firecallItem?.layerType;
    this.sampleRate = firecallItem?.sampleRate;
  }

  public static firebaseCollectionName(): string {
    return 'layer';
  }

  public markerName(): string {
    return 'Ebene';
  }

  public icon(): Icon<IconOptions> {
    return leafletIcons().layer;
  }

  public static factory(): FirecallItemBase {
    return new FirecallItemLayer();
  }

  public copy(): FirecallItemBase {
    return Object.assign(new FirecallItemLayer(this.data()), this);
  }

  public fields(): SimpleMap<string> {
    const isGrouped = this.grouped === 'true' || this.grouped === true as any;
    return {
      ...super.fields(),
      showLabels: 'Labels anzeigen',
      defaultVisible: 'Standardmäßig sichtbar',
      grouped: 'Elemente gruppieren',
      ...(isGrouped
        ? {
            summaryPosition: 'Zusammenfassung Position',
            clusterMode: 'Gruppierung',
          }
        : {}),
    };
  }

  public fieldTypes(): SimpleMap<string> {
    return {
      ...super.fieldTypes(),
      showLabels: 'boolean',
      defaultVisible: 'boolean',
      grouped: 'boolean',
      summaryPosition: 'select',
      clusterMode: 'select',
    };
  }

  public selectValues(): SimpleMap<SelectOptions> {
    return {
      ...super.selectValues(),
      summaryPosition: {
        off: 'Aus',
        hover: 'Bei Hover',
        top: 'Oben',
        bottom: 'Unten',
        left: 'Links',
        right: 'Rechts',
      },
      clusterMode: {
        wenig: 'Wenig',
        normal: 'Normal',
        viel: 'Viel',
      },
    };
  }

  public data(): FirecallLayer {
    return {
      ...super.data(),
      grouped: this.grouped,
      summaryPosition: this.summaryPosition,
      clusterMode: this.clusterMode,
      showLabels: this.showLabels,
      defaultVisible: this.defaultVisible,
      ...(this.dataSchema.length > 0 ? { dataSchema: this.dataSchema } : {}),
      ...(this.heatmapConfig ? { heatmapConfig: this.heatmapConfig } : {}),
      ...(this.labelFields ? { labelFields: this.labelFields } : {}),
      ...(this.layerType ? { layerType: this.layerType } : {}),
      ...(this.sampleRate ? { sampleRate: this.sampleRate } : {}),
    };
  }
}
