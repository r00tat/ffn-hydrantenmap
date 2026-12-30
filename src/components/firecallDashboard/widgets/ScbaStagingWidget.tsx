'use client';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import { useTranslations } from 'next-intl';
import { isWithUnit, truppLabel } from '../../../common/atemschutz';
import useAtemschutzEinsatzdaten from '../../../hooks/useAtemschutzEinsatzdaten';
import useAtemschutzGeraete, {
  useAtemschutzSearchGroupIds,
} from '../../../hooks/useAtemschutzGeraete';
import useAtemschutzPersonSuggestions from '../../../hooks/useAtemschutzPersonSuggestions';
import { useFirecallFeature } from '../../../hooks/useFeature';
import TruppsTab from '../../Atemschutz/TruppsTab';
import useStagingTeamActions from '../../Atemschutz/useStagingTeamActions';
import { useDashboard, type WidgetProps } from '../dashboardContext';
import { Metric, useTimeOfDay, WidgetEmpty, WidgetList, WidgetRow } from '../widgetUi';

const ROWS_M = 5;

function StagingTeams() {
  const { firecall, canWrite } = useDashboard();
  const { trupps } = useAtemschutzEinsatzdaten(firecall.id);
  const { feuerwehren } = useAtemschutzGeraete(useAtemschutzSearchGroupIds(firecall.group));
  const personSuggestions = useAtemschutzPersonSuggestions(firecall.group, {
    trupps: trupps.protokoll,
    asspLeiter: firecall.asspLeiter,
    asspFuellpersonal: firecall.asspFuellpersonal,
  });
  const actions = useStagingTeamActions(firecall.id, trupps.protokoll);
  const canAdd = useFirecallFeature('atemschutz') && canWrite;
  return (
    <TruppsTab
      trupps={trupps}
      feuerwehren={feuerwehren}
      personSuggestions={personSuggestions}
      canWrite={canWrite}
      canAdd={canAdd}
      {...actions}
    />
  );
}

function StagingSummary({ size }: WidgetProps) {
  const t = useTranslations('firecallDashboard.scbaStaging');
  const tScba = useTranslations('atemschutz');
  const time = useTimeOfDay();
  const { firecall, canWrite } = useDashboard();
  const { trupps } = useAtemschutzEinsatzdaten(firecall.id);
  const actions = useStagingTeamActions(firecall.id, trupps.protokoll);
  const ready = trupps.bereit.filter((x) => !isWithUnit(x));
  const returned = trupps.zurueck.filter((x) => !isWithUnit(x));

  if (size === 'S') {
    return <Metric value={ready.length} label={t('ready', { returned: returned.length })} />;
  }
  const rows = [...ready, ...returned];
  return (
    <>
      <Box sx={{ mb: 0.5 }}>
        <WidgetEmpty>{t('leader', { name: firecall.asspLeiter || '–' })}</WidgetEmpty>
      </Box>
      {rows.length === 0 ? (
        <WidgetEmpty>{t('empty')}</WidgetEmpty>
      ) : (
        <WidgetList>
          {rows.slice(0, ROWS_M).map((trupp) => (
            <WidgetRow
              key={trupp.id}
              primary={truppLabel(trupp)}
              secondary={
                trupp.status === 'zurueck'
                  ? t('returnedAt', { time: time(trupp.rueckkehrZeit) })
                  : t('readySince', { time: time(trupp.bereitSeit) })
              }
              actions={
                canWrite &&
                trupp.status === 'zurueck' && (
                  <Button size="small" onClick={() => void actions.onWiederBereit(trupp)}>
                    {tScba('ueberwachung.actions.bereitZumAbmarsch')}
                  </Button>
                )
              }
            />
          ))}
        </WidgetList>
      )}
    </>
  );
}

/** Breathing apparatus staging area: who is available, expanded all teams. */
export default function ScbaStagingWidget({ size }: WidgetProps) {
  return size === 'L' ? <StagingTeams /> : <StagingSummary size={size} />;
}
