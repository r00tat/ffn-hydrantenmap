'use client';

import { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import {
  MAX_TRUPP_MITGLIEDER,
  merkeUmbenennung,
  PA_SAETZE,
  PA_TYPEN,
  sanitizePersonen,
  truppLabel,
  type AtemschutzTrupp,
  type Geraetesatz,
  type PaTypKey,
  type Umbenennungen,
} from '../../common/atemschutz';
import {
  geraetesatzVon,
  rechnerischeEinsatzdauerMin,
} from '../../common/atemschutzUeberwachung';
import PersonChipsInput from './PersonChipsInput';

export interface UeberwachungEingabe {
  ueberwachtVon: string;
  einsatzziel: string;
  /** Das WAS des Befehls — hier nachgetragen oder geändert. */
  auftrag: string;
  /** Die taktische Einheit, der der Trupp zugeordnet ist. */
  entsendetAn: string;
  /** Department and name, completed for a team started without details. */
  feuerwehr: string;
  truppName: string;
  /** Die Namen des Trupps — hier nachgetragen oder korrigiert. */
  mitglieder: string[];
  /** Korrigierte Namen — die Träger der Geräte ziehen mit. */
  umbenennungen: Umbenennungen;
  paTyp: PaTypKey;
  satz: Geraetesatz;
}

export interface UeberwachungDialogProps {
  open: boolean;
  trupp: AtemschutzTrupp;
  /** Der Gerätesatz, der in dieser Feuerwehr der Regelfall ist. */
  vorgabe: Geraetesatz;
  /** Namen aus dem Einsatz — Mannschaft, ASSP-Leitung, Truppmitglieder. */
  personSuggestions: string[];
  /** Fire departments of the inventory. */
  feuerwehren: string[];
  /** Fahrzeuge und taktische Einheiten des Einsatzes. */
  einheitVorschlaege: string[];
  /** Ob die Verantwortung erstmals übernommen wird. */
  istUebernahme: boolean;
  onClose: () => void;
  onSave: (input: UeberwachungEingabe) => Promise<void>;
}

/**
 * Die Zeitkontrolle übernehmen oder ihre Angaben ändern.
 *
 * Was die Übernahme *tut* — und warum sie nicht bloß ein Formular ist: Sie hält
 * den Wechsel der Verantwortung vom Sammelplatz zum Gruppenkommandanten fest
 * (FH-06 5.3.4), trägt das Gerät des Übernehmenden in die Empfängerliste der
 * Warnungen ein und legt mit dem Gerätesatz die Grundlage fest, auf der Drittel-
 * und Rückzugszeitpunkt überhaupt gerechnet werden. Deshalb steht der Hinweis
 * oben im Dialog: „Zeitkontrolle übernehmen" allein sagt nicht, dass danach das
 * Telefon läutet.
 *
 * Der Gerätesatz steht hier und nicht am Trupp-Dialog des Sammelplatzes: Am
 * Sammelplatz wird ausgegeben, überwacht wird beim Gruppenkommandanten, und nur
 * dort wird gerechnet. Vorbelegt ist er aus dem eigenen Flaschenbestand — ohne
 * erfasste Flaschen bleibt der Standard-Pressluftatmer.
 */
export default function UeberwachungDialog({
  open,
  trupp,
  vorgabe,
  personSuggestions,
  feuerwehren,
  einheitVorschlaege,
  istUebernahme,
  onClose,
  onSave,
}: UeberwachungDialogProps) {
  const t = useTranslations('atemschutz');
  const tCommon = useTranslations('common');

  /**
   * Bereinigt und ohne Dubletten — hier und nicht beim Aufrufer.
   *
   * Der Name **ist** der Schlüssel der Autocomplete-Option; steht er zweimal in
   * der Liste, warnt React („two children with the same key") und kann Einträge
   * verschlucken. Die Aufrufer setzen die Liste aus mehreren Quellen zusammen
   * (Truppmitglieder, eigener Name, Personen der Gruppe), und die überschneiden
   * sich naturgemäß: Ein Truppmitglied ist auch eine Person der Gruppe. Die
   * Reihenfolge bleibt dabei erhalten, der erste Treffer gewinnt — damit stehen
   * die Namen des Trupps weiterhin oben.
   */
  const namen = useMemo(
    () => sanitizePersonen(personSuggestions),
    [personSuggestions],
  );

  const [ueberwachtVon, setUeberwachtVon] = useState(trupp.ueberwachtVon ?? '');
  const [einsatzziel, setEinsatzziel] = useState(trupp.einsatzziel ?? '');
  const [auftrag, setAuftrag] = useState(trupp.auftrag ?? '');
  const [entsendetAn, setEntsendetAn] = useState(trupp.entsendetAn ?? '');
  const [feuerwehr, setFeuerwehr] = useState(trupp.feuerwehr ?? '');
  const [truppName, setTruppName] = useState(trupp.truppName ?? '');
  const [umbenennungen, setUmbenennungen] = useState<Umbenennungen>({});
  const [mitglieder, setMitglieder] = useState<string[]>(
    () => trupp.mitglieder ?? [],
  );
  const [paTyp, setPaTyp] = useState<PaTypKey>(
    // Ohne Angabe am Trupp `custom` mit der Bestandsvorgabe: Das ist genau der
    // Satz, mit dem ohnehin gerechnet würde, und er steht damit sichtbar im
    // Formular statt still im Code.
    trupp.paTyp ?? 'custom',
  );
  const [satz, setSatz] = useState<Geraetesatz>(() =>
    geraetesatzVon(trupp, vorgabe),
  );
  const [saving, setSaving] = useState(false);

  const aktuellerSatz = paTyp === 'custom' ? satz : PA_SAETZE[paTyp];
  const dauer = rechnerischeEinsatzdauerMin(aktuellerSatz);

  const setSatzFeld = (feld: keyof Geraetesatz, wert: string) => {
    const zahl = Number(wert.replace(',', '.'));
    setSatz((prev) => ({
      ...prev,
      [feld]: Number.isFinite(zahl) && zahl > 0 ? zahl : 0,
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave({
        ueberwachtVon,
        einsatzziel,
        auftrag,
        entsendetAn,
        feuerwehr,
        truppName,
        mitglieder,
        umbenennungen,
        paTyp,
        satz: aktuellerSatz,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>
        {istUebernahme
          ? t('ueberwachung.uebernehmenTitle')
          : t('ueberwachung.bearbeitenTitle')}
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <Typography variant="body2" color="text.secondary">
            {truppLabel(trupp)}
          </Typography>
          {istUebernahme && (
            // Nur bei der Übernahme: Wer den Dialog später zum Bearbeiten
            // öffnet, hat die Kontrolle längst und braucht die Erklärung nicht
            // mehr.
            <>
              <Alert severity="info">
                {t('ueberwachung.uebernehmenHinweis')}
              </Alert>
              {/* Die Abgrenzung der Unterlage steht hier und nicht mehr
                  dauerhaft oben auf der Seite: Dort nahm sie in jedem Einsatz
                  Platz weg, gelesen werden muss sie in dem Moment, in dem
                  jemand „übernehmen" drückt. */}
              <Typography variant="caption" color="text.secondary">
                {t('ueberwachung.verantwortungHinweis')}
              </Typography>
            </>
          )}
          <Autocomplete
            freeSolo
            fullWidth
            options={feuerwehren}
            value={feuerwehr}
            onInputChange={(_, next) => setFeuerwehr(next ?? '')}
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
            value={truppName}
            onChange={(e) => setTruppName(e.target.value)}
          />
          {/* Die Namen sind hier änderbar und nicht nur am Sammelplatz: Ein
              Trupp, der bei der eigenen Einheit erfasst wurde, hat keinen
              anderen Dialog, in dem ein nur mit Vornamen erfasster Name zu
              ergänzen wäre. */}
          <PersonChipsInput
            label={t('trupp.mitglieder')}
            helperText={t('trupp.mitgliederHint')}
            vollText={t('trupp.mitgliederVoll', { max: MAX_TRUPP_MITGLIEDER })}
            value={mitglieder}
            options={namen}
            max={MAX_TRUPP_MITGLIEDER}
            onChange={setMitglieder}
            onUmbenennen={(alt, neu) =>
              setUmbenennungen((prev) => merkeUmbenennung(prev, alt, neu))
            }
          />
          {/* Die Einheit steht oben: Sie ist die Frage, die vor allen anderen
              beantwortet ist — „welches Fahrzeug hat den Trupp?" —, und sie
              fehlt vollständig, wenn der Trupp nie über einen Sammelplatz lief. */}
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
          {/* Das WAS vor dem WO — dieselbe Reihenfolge wie im
              `EinsatzauftragDialog` und die, in der der Befehl gegeben wird. */}
          <TextField
            fullWidth
            label={t('ueberwachung.auftrag')}
            helperText={t('ueberwachung.auftragHint')}
            value={auftrag}
            onChange={(e) => setAuftrag(e.target.value)}
          />
          <TextField
            fullWidth
            label={t('ueberwachung.einsatzziel')}
            helperText={t('ueberwachung.einsatzzielHint')}
            value={einsatzziel}
            onChange={(e) => setEinsatzziel(e.target.value)}
          />
          <Autocomplete
            freeSolo
            fullWidth
            options={namen}
            value={ueberwachtVon}
            onInputChange={(_, next) => setUeberwachtVon(next ?? '')}
            onChange={(_, next) =>
              setUeberwachtVon(typeof next === 'string' ? next : '')
            }
            renderInput={(params) => (
              <TextField
                {...params}
                label={t('ueberwachung.ueberwachtVon')}
                helperText={t('ueberwachung.ueberwachtVonHint')}
              />
            )}
          />
          <TextField
            select
            fullWidth
            label={t('ueberwachung.paTyp')}
            value={paTyp}
            onChange={(e) => setPaTyp(e.target.value as PaTypKey)}
          >
            {PA_TYPEN.map((key) => (
              <MenuItem key={key} value={key}>
                {t(`ueberwachung.paTypen.${key}` as 'ueberwachung.paTypen.custom')}
              </MenuItem>
            ))}
          </TextField>
          {paTyp === 'custom' && (
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <TextField
                fullWidth
                type="number"
                label={t('ueberwachung.flaschenAnzahl')}
                value={satz.flaschenAnzahl || ''}
                slotProps={{ htmlInput: { inputMode: 'numeric' } }}
                onChange={(e) => setSatzFeld('flaschenAnzahl', e.target.value)}
              />
              <TextField
                fullWidth
                type="number"
                label={t('ueberwachung.flaschenVolumen')}
                value={satz.flaschenVolumen || ''}
                slotProps={{ htmlInput: { inputMode: 'decimal', step: 0.1 } }}
                onChange={(e) => setSatzFeld('flaschenVolumen', e.target.value)}
              />
              <TextField
                fullWidth
                type="number"
                label={t('ueberwachung.fuellDruck')}
                value={satz.fuellDruck || ''}
                slotProps={{ htmlInput: { inputMode: 'numeric' } }}
                onChange={(e) => setSatzFeld('fuellDruck', e.target.value)}
              />
            </Stack>
          )}
          <Typography variant="body2" color="text.secondary">
            {t('ueberwachung.rechnerischeDauer', {
              minuten: Math.round(dauer),
            })}
          </Typography>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{tCommon('cancel')}</Button>
        <Button
          variant="contained"
          disabled={saving || !(dauer > 0)}
          onClick={handleSave}
        >
          {istUebernahme
            ? t('ueberwachung.actions.uebernehmen')
            : tCommon('save')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
