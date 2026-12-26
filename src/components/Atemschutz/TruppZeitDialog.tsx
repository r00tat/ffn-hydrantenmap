'use client';

import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { rueckkehrPatch, type TruppPatch } from '../../common/atemschutz';
import { fromLocalInput, toLocalInput } from '../../common/zeitEingabe';

export interface TruppZeitDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: (patch: TruppPatch) => Promise<void>;
  /** What the caller calls the step, as title and button. */
  label?: string;
}

/**
 * Die Rückkehr eines Trupps — Zeit und Druck.
 *
 * Nur noch die Rückkehr: Das Entsenden ist in zwei Dialoge zerfallen, die
 * verschiedene Dinge tun — `TruppZuteilungDialog` übergibt an eine Einheit,
 * `EinsatzauftragDialog` schickt unter Atemschutz. Ein Dialog, der sich je
 * nach Aufrufer anders beschriftet und einen anderen Patch schreibt, war einer
 * zu wenig.
 *
 * Wo die Rückkehr erfasst wird — Sammelplatz oder Überwachung —, spielt keine
 * Rolle: Das Ereignis ist der Zustandswechsel, nicht die Seite.
 */
export default function TruppZeitDialog({
  open,
  onClose,
  onConfirm,
  label,
}: TruppZeitDialogProps) {
  const t = useTranslations('atemschutz');
  const tCommon = useTranslations('common');

  const [zeit, setZeit] = useState(() => toLocalInput(new Date()));
  /**
   * Ob die Zeit von Hand geändert wurde — entscheidet über die **Sekunden**.
   * `datetime-local` kennt nur Minuten, und aus Abmarsch und Rückkehr
   * errechnet sich die Einsatzdauer im Tagebuch.
   */
  const [zeitGeaendert, setZeitGeaendert] = useState(false);
  const [druck, setDruck] = useState('');
  const [saving, setSaving] = useState(false);

  const druckWert = druck.trim()
    ? Number(druck.trim().replace(',', '.'))
    : undefined;

  const handleConfirm = async () => {
    setSaving(true);
    try {
      await onConfirm(
        rueckkehrPatch({
          rueckkehrZeit:
            (zeitGeaendert ? fromLocalInput(zeit) : undefined) ??
            new Date().toISOString(),
          druckRueckkehr: Number.isFinite(druckWert) ? druckWert : undefined,
        }),
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>{label ?? t('trupp.rueckkehrTitle')}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField
            fullWidth
            type="datetime-local"
            label={t('trupp.rueckkehrZeit')}
            value={zeit}
            onChange={(e) => {
              setZeit(e.target.value);
              setZeitGeaendert(true);
            }}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <TextField
            fullWidth
            type="number"
            label={t('trupp.druckRueckkehr')}
            value={druck}
            slotProps={{ htmlInput: { inputMode: 'numeric' } }}
            onChange={(e) => setDruck(e.target.value)}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{tCommon('cancel')}</Button>
        <Button variant="contained" disabled={saving} onClick={handleConfirm}>
          {label ?? t('trupp.actions.rueckkehr')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
