'use client';

import { useEffect } from 'react';
import { mergeGasSchema } from '../../hooks/gasdetector/reading';
import { useFirecallLayers } from '../../hooks/useFirecallLayers';
import useFirecallItemUpdate from '../../hooks/useFirecallItemUpdate';
import { useGasDetector } from '../providers/GasDetectorProvider';
import { useGpsProvider } from '../providers/GpsProvider';

/**
 * Adds data fields to the recording layer when a gas or unit appears that it
 * does not know yet: an existing layer from another device, or a sensor that
 * switches from %LEL to Vol%.
 */
export default function GasLayerSchemaSync() {
  const { mode, layerId } = useGpsProvider();
  const { reading } = useGasDetector();
  const layers = useFirecallLayers();
  const updateItem = useFirecallItemUpdate();
  const layer = mode === 'gas' && layerId ? layers[layerId] : undefined;

  useEffect(() => {
    if (!layer || !reading) return;
    const dataSchema = mergeGasSchema(layer.dataSchema, reading.channels);
    if (!dataSchema) return;
    updateItem({ ...layer, dataSchema } as typeof layer).catch((err) =>
      console.error('[GasDetector] updating the layer fields failed', err),
    );
  }, [layer, reading, updateItem]);

  return null;
}
