'use client';

import Autocomplete from '@mui/material/Autocomplete';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { saveHiddenRecipients } from '../../../app/groups/einteilungRulesActions';
import { sanitizeHiddenRecipients } from '../../../common/hiddenRecipients';
import useBlaulichtSmsQualifications from '../../../hooks/useBlaulichtSmsQualifications';
import useEinteilungRules from '../../../hooks/useEinteilungRules';
import { useSnackbar } from '../../providers/SnackbarProvider';

/**
 * Reiter „Ausgeblendet" auf `/ausrueckeordnung`: BlaulichtSMS-Empfänger, die
 * keine Personen sind (Tablets), erscheinen nicht in Besatzung, Einteilung
 * und Monitor. Zur Wahl stehen die Empfänger der letzten Alarme, ein Name
 * lässt sich auch eintippen (docs/einteilung-vorschlag.md).
 */
export default function HiddenRecipientsTab({ groupId }: { groupId: string }) {
  const t = useTranslations('hiddenRecipients');
  const showSnackbar = useSnackbar();
  const { rules, loaded } = useEinteilungRules(groupId);
  const qualifications = useBlaulichtSmsQualifications(groupId);
  const [draft, setDraft] = useState<string[]>();
  const [saving, setSaving] = useState(false);

  const names = draft ?? rules?.hiddenRecipients ?? [];
  const options = useMemo(
    () => [...new Set((qualifications?.recipients ?? []).map((r) => r.name))],
    [qualifications],
  );

  if (!loaded) {
    return <Typography color="text.secondary">{t('loading')}</Typography>;
  }

  const save = async () => {
    setSaving(true);
    const result = await saveHiddenRecipients({ groupId, names });
    setSaving(false);
    if (result.success) {
      setDraft(undefined);
      showSnackbar(t('saved'), 'success');
    } else {
      showSnackbar(t('saveFailed'), 'error');
    }
  };

  return (
    <Stack spacing={2}>
      <Typography color="text.secondary">{t('intro')}</Typography>
      <Autocomplete
        multiple
        freeSolo
        options={options}
        value={names}
        filterSelectedOptions
        onChange={(_, value) => setDraft(sanitizeHiddenRecipients(value))}
        renderInput={(params) => (
          <TextField
            {...params}
            label={t('label')}
            helperText={qualifications?.error ? t('unavailable') : t('helper')}
          />
        )}
      />
      <Stack direction="row" spacing={2} sx={{ justifyContent: 'flex-end' }}>
        {draft !== undefined && (
          <Button onClick={() => setDraft(undefined)} disabled={saving}>
            {t('discard')}
          </Button>
        )}
        <Button variant="contained" onClick={save} disabled={draft === undefined || saving}>
          {t('save')}
        </Button>
      </Stack>
    </Stack>
  );
}
