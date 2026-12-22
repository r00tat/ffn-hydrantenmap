'use client';

import { useEffect } from 'react';
import { mergeWeatherSchema } from '../../common/stationWeather';
import { mergeGasSchema } from '../../hooks/gasdetector/reading';
import { useFirecallLayers } from '../../hooks/useFirecallLayers';
import useFirecallItemUpdate from '../../hooks/useFirecallItemUpdate';
import { useGasDetector } from '../providers/GasDetectorProvider';
import { useGpsProvider } from '../providers/GpsProvider';

/**
 * Adds data fields to the recording layer that it does not know yet: a gas or
 * unit that appears later (another device, a switch from %LEL to Vol%) and the
 * weather. One update for both, because updates replace the whole layer.
 */
export default function RecordingLayerSchemaSync() {
  const { mode, layerId, weather } = useGpsProvider();
  const { reading } = useGasDetector();
  const layers = useFirecallLayers();
  const updateItem = useFirecallItemUpdate();
  const layer =
    (mode === 'gas' || mode === 'radiacode') && layerId
      ? layers[layerId]
      : undefined;
  const channels = mode === 'gas' ? reading?.channels : undefined;
  const hasWeather = weather !== null;

  useEffect(() => {
    if (!layer) return;
    const withGas = channels ? mergeGasSchema(layer.dataSchema, channels) : null;
    const withWeather = hasWeather
      ? mergeWeatherSchema(withGas ?? layer.dataSchema)
      : null;
    const dataSchema = withWeather ?? withGas;
    if (!dataSchema) return;
    updateItem({ ...layer, dataSchema } as typeof layer).catch((err) =>
      console.error('[Recording] updating the layer fields failed', err),
    );
  }, [layer, channels, hasWeather, updateItem]);

  return null;
}
