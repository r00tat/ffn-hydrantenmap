'use client';

import Button from '@mui/material/Button';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useRouteEnabled } from '../../../hooks/useFeature';
import useFirecallWriteAccess from '../../../hooks/useFirecallWriteAccess';
import { useCanAny } from '../../../hooks/usePermissions';
import LicensePlateQuery from '../../Kennzeichen/LicensePlateQuery';
import RescueSheetSearch from '../../Rettungskarten/RescueSheetSearch';
import FirecallLink from '../../site/FirecallLink';
import type { WidgetProps } from '../dashboardContext';
import { WidgetActions } from '../widgetUi';

/** Which of the two searches the user may use here. */
export function useVehicleLookup(): { licensePlate: boolean; rescueSheets: boolean } {
  const isRouteEnabled = useRouteEnabled();
  const canQuery = useCanAny('kennzeichen.query');
  // Every query is documented in the diary of the firecall.
  const canWrite = useFirecallWriteAccess();
  return {
    licensePlate: canQuery && canWrite && isRouteEnabled('/kennzeichen'),
    rescueSheets: isRouteEnabled('/rettungskarten'),
  };
}

export default function VehicleLookupWidget(_props: WidgetProps) {
  const t = useTranslations('firecallDashboard.vehicleLookup');
  const { licensePlate, rescueSheets } = useVehicleLookup();
  const [selected, setSelected] = useState<'licensePlate' | 'rescueSheet'>('licensePlate');
  const mode = !licensePlate ? 'rescueSheet' : !rescueSheets ? 'licensePlate' : selected;

  return (
    <>
      <WidgetActions>
        <Button
          size="small"
          component={FirecallLink}
          href={mode === 'licensePlate' ? '/kennzeichen' : '/rettungskarten'}
        >
          {t('openPage')}
        </Button>
      </WidgetActions>
      {licensePlate && rescueSheets && (
        <ToggleButtonGroup
          exclusive
          size="small"
          value={mode}
          onChange={(_, next: typeof selected | null) => next && setSelected(next)}
          sx={{ mb: 1.5 }}
        >
          <ToggleButton value="licensePlate">{t('licensePlate')}</ToggleButton>
          <ToggleButton value="rescueSheet">{t('rescueSheet')}</ToggleButton>
        </ToggleButtonGroup>
      )}
      {mode === 'licensePlate' ? <LicensePlateQuery /> : <RescueSheetSearch embedded />}
    </>
  );
}
