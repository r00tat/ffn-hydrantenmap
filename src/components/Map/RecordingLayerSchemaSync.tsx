'use client';

import { doc } from 'firebase/firestore';
import { useEffect, useRef } from 'react';
import { mergeWeatherSchema } from '../../common/stationWeather';
import { mergeGasSchema } from '../../hooks/gasdetector/reading';
import { GasChannelReading } from '../../hooks/gasdetector/types';
import { cachedDocData } from '../../hooks/cachedDocData';
import { useFirecallId } from '../../hooks/useFirecall';
import { useFirecallLayers } from '../../hooks/useFirecallLayers';
import useFirecallItemUpdate from '../../hooks/useFirecallItemUpdate';
import { useMapEditorCanEdit } from '../../hooks/useMapEditor';
import { firestore } from '../firebase/firebase';
import {
  DataSchemaField,
  FIRECALL_COLLECTION_ID,
  FIRECALL_LAYERS_COLLECTION_ID,
  FirecallLayer,
} from '../firebase/firestore';
import { useGasDetector } from '../providers/GasDetectorProvider';
import { useGpsProvider } from '../providers/GpsProvider';

/** One per recording: the Radiacode and the gas detector use their own layers. */
export default function RecordingLayerSchemaSync() {
  const { tracks } = useGpsProvider();
  const { reading } = useGasDetector();
  return (
    <>
      {tracks.radiacode?.layerId && (
        <LayerSchemaSync layerId={tracks.radiacode.layerId} />
      )}
      {tracks.gas?.layerId && (
        <LayerSchemaSync
          layerId={tracks.gas.layerId}
          channels={reading?.channels}
        />
      )}
    </>
  );
}

/**
 * Adds data fields to the recording layer that it does not know yet: a gas or
 * unit that appears later (another device, a switch from %LEL to Vol%) and the
 * weather. One update for both, because updates replace the whole layer.
 *
 * For the same reason the update starts from the live document: in history mode,
 * and shortly after leaving it, the layers of the page are those of a snapshot.
 */
function LayerSchemaSync({
  layerId,
  channels,
}: {
  layerId: string;
  channels?: GasChannelReading[];
}) {
  const { weather } = useGpsProvider();
  const layers = useFirecallLayers();
  const updateItem = useFirecallItemUpdate('derived');
  const firecallId = useFirecallId();
  const canEdit = useMapEditorCanEdit();
  const updatingRef = useRef(false);
  const layer = layers[layerId];
  const hasWeather = weather !== null;

  useEffect(() => {
    if (!canEdit || !layer?.id || updatingRef.current) return;
    const { id } = layer;
    const merge = (schema: DataSchemaField[] | undefined) => {
      const withGas = channels ? mergeGasSchema(schema, channels) : null;
      const withWeather = hasWeather
        ? mergeWeatherSchema(withGas ?? schema)
        : null;
      return withWeather ?? withGas;
    };
    if (!merge(layer.dataSchema)) return;
    const update = async () => {
      const live = (await cachedDocData(
        doc(
          firestore,
          FIRECALL_COLLECTION_ID,
          firecallId,
          FIRECALL_LAYERS_COLLECTION_ID,
          id,
        ),
      )) as FirecallLayer | undefined;
      const dataSchema = live && merge(live.dataSchema);
      if (dataSchema) await updateItem({ ...live, id, dataSchema } as FirecallLayer);
    };
    updatingRef.current = true;
    update()
      .catch((err) =>
        console.error('[Recording] updating the layer fields failed', err),
      )
      .finally(() => {
        updatingRef.current = false;
      });
  }, [canEdit, firecallId, layer, channels, hasWeather, updateItem]);

  return null;
}
