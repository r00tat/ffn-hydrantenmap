'use client';

import { useState } from 'react';
import Autocomplete from '@mui/material/Autocomplete';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import {
  MAX_TRUPP_MITGLIEDER,
  type AtemschutzTrupp,
  merkeUmbenennung,
  type TruppInput,
  type Umbenennungen,
} from '../../common/atemschutz';
import PersonChipsInput from './PersonChipsInput';

export interface TruppDialogProps {
  open: boolean;
  /** Fehlt beim Anlegen. */
  trupp?: AtemschutzTrupp;
  feuerwehren: string[];
  personSuggestions: string[];
  /**
   * Fahrzeuge und taktische Einheiten des Einsatzes. **Fehlt** die Angabe,
   * entfällt das Feld — am Sammelplatz steht beim Erfassen noch nicht fest,
   * wohin der Trupp geht, dort wird die Einheit erst beim Entsenden gefragt.
   */
  einheitVorschlaege?: string[];
  /**
   * Vorbelegung beim **Anlegen** — die eigene Einheit des Geräts bzw. die des
   * aktiven Reiters. Am bestehenden Trupp gilt sein eigener Wert.
   */
  einheitVorgabe?: string;
  /** Name of a **new** team, so that it can be saved without any input. */
  defaultName?: string;
  /**
   * Fire department of a **new** team. Only for the monitoring page: at the
   * staging area teams of other departments arrive.
   */
  defaultFeuerwehr?: string;
  onClose: () => void;
  onSave: (input: TruppInput) => Promise<void>;
  /**
   * Main action for a new team: create it and go on to the start dialog. The
   * caller replaces this dialog, so it is not closed from here.
   */
  onSaveAndStart?: (input: TruppInput) => Promise<void>;
}

export default function TruppDialog({
  open,
  trupp,
  feuerwehren,
  personSuggestions,
  einheitVorschlaege,
  einheitVorgabe,
  defaultName,
  defaultFeuerwehr,
  onClose,
  onSave,
  onSaveAndStart,
}: TruppDialogProps) {
  const t = useTranslations('atemschutz');
  const tCommon = useTranslations('common');

  // `undefined` until edited: the defaults may only arrive once the teams and
  // the group are loaded.
  const [editedName, setTruppName] = useState<string>();
  const [editedFeuerwehr, setFeuerwehr] = useState<string>();
  const truppName = editedName ?? (trupp ? trupp.truppName : defaultName) ?? '';
  const feuerwehr = editedFeuerwehr ?? (trupp ? trupp.feuerwehr : defaultFeuerwehr) ?? '';
  const [umbenennungen, setUmbenennungen] = useState<Umbenennungen>({});
  const [mitglieder, setMitglieder] = useState<string[]>(
    () => trupp?.mitglieder ?? [],
  );
  const [bemerkung, setBemerkung] = useState(trupp?.bemerkung ?? '');
  const [entsendetAn, setEntsendetAn] = useState(
    trupp?.entsendetAn ?? einheitVorgabe ?? '',
  );
  const [saving, setSaving] = useState(false);

  const input: TruppInput = {
    truppName,
    feuerwehr,
    mitglieder,
    bemerkung,
    // Not asked, not sent: otherwise saving would clear the unit.
    ...(einheitVorschlaege ? { entsendetAn } : {}),
    umbenennungen,
  };
  const startAction = trupp ? undefined : onSaveAndStart;

  const save = async (action: () => Promise<void>) => {
    setSaving(true);
    try {
      await action();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>
        {trupp ? t('trupp.dialogTitleEdit') : t('trupp.dialogTitleNew')}
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {!trupp && (
            <Typography variant="body2" color="text.secondary">
              {t('trupp.optionalHint')}
            </Typography>
          )}
          <Autocomplete
            freeSolo
            fullWidth
            options={feuerwehren}
            value={feuerwehr}
            onInputChange={(_, next, reason) => {
              // `reset` only mirrors the value, it is no input by the user.
              if (reason !== 'reset') setFeuerwehr(next ?? '');
            }}
            onChange={(_, next) =>
              setFeuerwehr(typeof next === 'string' ? next : '')
            }
            renderInput={(params) => (
              <TextField {...params} label={t('trupp.feuerwehr')} />
            )}
          />
          <TextField
            fullWidth
            label={t('trupp.name')}
            helperText={trupp ? undefined : t('trupp.nameHint')}
            value={truppName}
            onChange={(e) => setTruppName(e.target.value)}
          />
          <PersonChipsInput
            label={t('trupp.mitglieder')}
            helperText={t('trupp.mitgliederHint')}
            vollText={t('trupp.mitgliederVoll', { max: MAX_TRUPP_MITGLIEDER })}
            value={mitglieder}
            options={personSuggestions}
            max={MAX_TRUPP_MITGLIEDER}
            onChange={setMitglieder}
            onUmbenennen={(alt, neu) =>
              setUmbenennungen((prev) => merkeUmbenennung(prev, alt, neu))
            }
          />
          {einheitVorschlaege && (
            <Autocomplete
              freeSolo
              fullWidth
              options={einheitVorschlaege}
              value={entsendetAn}
              onInputChange={(_, next) => setEntsendetAn(next ?? '')}
              onChange={(_, next) =>
                setEntsendetAn(typeof next === 'string' ? next : '')
              }
              renderInput={(params) => (
                <TextField
                  {...params}
                  label={t('ueberwachung.truppEinheit')}
                  helperText={t('ueberwachung.truppEinheitHint')}
                />
              )}
            />
          )}
          <TextField
            fullWidth
            multiline
            minRows={2}
            label={t('trupp.bemerkung')}
            value={bemerkung}
            onChange={(e) => setBemerkung(e.target.value)}
          />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap', rowGap: 1 }}>
        <Button onClick={onClose}>{tCommon('cancel')}</Button>
        <Button
          variant={startAction ? 'text' : 'contained'}
          disabled={saving}
          onClick={() =>
            save(async () => {
              await onSave(input);
              onClose();
            })
          }
        >
          {tCommon('save')}
        </Button>
        {startAction && (
          <Button
            variant="contained"
            disabled={saving}
            onClick={() => save(() => startAction(input))}
          >
            {t('trupp.saveAndStart')}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
