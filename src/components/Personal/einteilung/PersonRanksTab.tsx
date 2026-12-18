'use client';

import Alert from '@mui/material/Alert';
import Stack from '@mui/material/Stack';
import { useTranslations } from 'next-intl';
import {
  EMPTY_EINTEILUNG_RULES,
  usedShortForms,
} from '../../../common/crewProposal/einteilungRules';
import { appQualificationShortForms } from '../../../common/crewProposal/appQualifications';
import useBlaulichtSmsQualifications from '../../../hooks/useBlaulichtSmsQualifications';
import useEinteilungRules from '../../../hooks/useEinteilungRules';
import useFahrtenbuchPersons from '../../../hooks/useFahrtenbuchPersons';
import PersonRanksEditor from './PersonRanksEditor';
import { shortFormOptions } from './RankListEditor';

/**
 * Reiter „Rang je Qualifikation" auf `/ausrueckeordnung`: die Tabelle Person ×
 * Qualifikation. Eigener Reiter statt unter den Regeln, weil die Tabelle breit
 * ist und mit den Ranglisten nichts teilt außer den Kürzeln.
 */
export default function PersonRanksTab({ groupId }: { groupId: string }) {
  const t = useTranslations('einteilungRules');
  const { rules } = useEinteilungRules(groupId);
  const { persons } = useFahrtenbuchPersons(groupId);
  const qualifications = useBlaulichtSmsQualifications(groupId);

  const catalog = qualifications?.catalog ?? [];
  const ruleShortForms = usedShortForms(rules ?? EMPTY_EINTEILUNG_RULES);
  // Kürzel, die nur in der Einsatzkarte vergeben sind (TEC), sind auch Spalten.
  const appShortForms = appQualificationShortForms(persons);

  return (
    <Stack spacing={2}>
      {qualifications?.error && <Alert severity="info">{t('qualificationsUnavailable')}</Alert>}
      {qualifications && !qualifications.error && catalog.length === 0 && (
        <Alert severity="info">{t('noAlarms')}</Alert>
      )}
      <PersonRanksEditor
        groupId={groupId}
        persons={persons}
        recipients={qualifications?.recipients ?? []}
        catalog={catalog}
        ruleShortForms={ruleShortForms}
        appShortForms={appShortForms}
        allShortForms={shortFormOptions(catalog, [...ruleShortForms, ...appShortForms])}
      />
    </Stack>
  );
}
