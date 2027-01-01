'use client';

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import type {
  PersonRanksChange,
  PersonRanksImport,
} from '../../../common/crewProposal/personRanksCsv';

/**
 * What an imported file changes, and which rows could not be used. The changes
 * are only entered in the table at this point, saving is up to the user.
 */
export default function PersonRanksImportResult({
  result,
  onDiscard,
  onClose,
}: {
  result: PersonRanksImport;
  onDiscard: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('einteilungRules');

  if (result.fileError) {
    return (
      <Alert severity="error" onClose={onClose}>
        {t(`ranksImport.${result.fileError}`)}
      </Alert>
    );
  }

  const value = (rank?: number) => rank ?? '–';
  const describe = (change: PersonRanksChange) =>
    [
      ...change.ranks.map((r) => `${r.shortForm} ${value(r.from)} → ${value(r.to)}`),
      ...(change.appQualifications
        ? [
            t('ranksImport.appQualifications', {
              from: change.appQualifications.from.join(', ') || '–',
              to: change.appQualifications.to.join(', ') || '–',
            }),
          ]
        : []),
    ].join(' · ');

  return (
    <>
      {result.issues.length > 0 && (
        <Alert severity="warning">
          <Typography variant="body2">
            {t('ranksImport.issues', { count: result.issues.length })}
          </Typography>
          <Box component="ul" sx={{ m: 0, pl: 2, maxHeight: 200, overflow: 'auto' }}>
            {result.issues.map((issue, index) => (
              <li key={index}>
                {t(`ranksImport.${issue.kind}`, {
                  row: issue.row,
                  name: issue.name,
                  value: issue.value ?? '',
                })}
              </li>
            ))}
          </Box>
        </Alert>
      )}
      {result.changes.length === 0 ? (
        <Alert severity="info" onClose={onClose}>
          {t('ranksImport.noChanges')}
        </Alert>
      ) : (
        <Alert
          severity="info"
          action={
            <Button color="inherit" size="small" onClick={onDiscard}>
              {t('ranksImport.discard')}
            </Button>
          }
        >
          <Typography variant="body2">
            {t('ranksImport.changes', { count: result.changes.length })}
          </Typography>
          <Box component="ul" sx={{ m: 0, pl: 2, maxHeight: 240, overflow: 'auto' }}>
            {result.changes.map((change) => (
              <li key={change.personId}>
                {change.name}: {describe(change)}
              </li>
            ))}
          </Box>
        </Alert>
      )}
    </>
  );
}
