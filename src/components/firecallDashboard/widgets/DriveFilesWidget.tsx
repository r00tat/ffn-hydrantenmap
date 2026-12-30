'use client';

import EinsatzDriveFotos from '../../drive/EinsatzDriveFotos';
import { useDashboard, type WidgetProps } from '../dashboardContext';

/** Photos in full resolution in the Google Drive of the fire department. */
export default function DriveFilesWidget({ size }: WidgetProps) {
  const { firecall } = useDashboard();
  return <EinsatzDriveFotos firecallId={firecall.id} size={size} />;
}
