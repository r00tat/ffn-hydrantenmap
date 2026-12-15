'use client';

import Autocomplete from '@mui/material/Autocomplete';
import type { SxProps, Theme } from '@mui/material/styles';
import TextField from '@mui/material/TextField';
import { useTranslations } from 'next-intl';
import { useCallback, useMemo, useState } from 'react';
import type { BlaulichtSmsAlarm } from '../../app/blaulicht-sms/actions';
import { collectUnconfirmedRecipients } from '../../common/crewMerge';
import { normalizePersonName, type FahrtenbuchPerson } from '../../common/fahrtenbuch';
import { isReserve, onDutyPersons } from '../../common/personal';
import type { BlaulichtSmsRecipient } from '../../hooks/useCrewAssignments';
import type { CrewAssignment } from '../firebase/firestore';

/**
 * Ein Eintrag der Auswahl „Weitere Person hinzufügen".
 *
 * Zwei Quellen: die Empfänger der Alarme, die nicht zugesagt haben, und die
 * Personenliste des Fahrtenbuchs. Letztere ist der Grund, dass die Auswahl auch
 * bei einem Einsatz ohne Alarm — oder für jemanden, der gar kein BlaulichtSMS
 * hat — Namen anbietet.
 */
interface CrewPersonOption {
  key: string;
  name: string;
  /** Nur bei einem Alarm-Empfänger; die Personenliste hat keine Empfänger-ID. */
  recipient?: BlaulichtSmsRecipient;
}

/**
 * Person zur Besatzung hinzufügen: Alarm-Empfänger ohne Zusage, die
 * Personenliste der Gruppe oder ein frei getippter Name. Gemeinsam für das
 * Besatzungs-Board der Einsatzübersicht und die Einteilung am Tablet.
 */
export default function CrewPersonSearch({
  alarms,
  crewAssignments,
  activePersons,
  onAddManual,
  onAddRecipient,
  label,
  sx,
}: {
  alarms: BlaulichtSmsAlarm[] | null | undefined;
  crewAssignments: CrewAssignment[];
  activePersons: FahrtenbuchPerson[];
  onAddManual: (name: string) => void;
  onAddRecipient: (recipient: BlaulichtSmsRecipient) => void;
  label?: string;
  sx?: SxProps<Theme>;
}) {
  const t = useTranslations('crew');
  const [newPersonName, setNewPersonName] = useState('');

  // Recipients across all alarms who did NOT confirm (no / unknown / pending),
  // je Person einmal, ohne wen, der in einem anderen Alarm zugesagt hat oder —
  // auch unter anderer ID — schon in der Besatzung steht (#835). Dazu die
  // Personenliste des Fahrtenbuchs.
  const additionalPersonOptions = useMemo<CrewPersonOption[]>(() => {
    // Über `normalizePersonName`, nicht über den rohen Namen: Aus BlaulichtSMS
    // kommt „Nachname Vorname", die Personenliste führt „Vorname Nachname" —
    // ohne das stünde derselbe Mensch zweimal in der Auswahl.
    const takenNames = new Set(crewAssignments.map((a) => normalizePersonName(a.name)));
    const options: CrewPersonOption[] = [];
    // Reservisten rücken nicht aus: weder aus dem Alarm (über die
    // BlaulichtSMS-ID oder den Namen) noch aus der Personenliste.
    const reserve = activePersons.filter(isReserve);
    const reserveIds = new Set(reserve.map((p) => p.blaulichtSmsRecipientId).filter(Boolean));
    const reserveNames = new Set(reserve.map((p) => normalizePersonName(p.name)));

    for (const recipient of collectUnconfirmedRecipients(alarms ?? [], crewAssignments)) {
      if (reserveIds.has(recipient.id) || reserveNames.has(normalizePersonName(recipient.name))) {
        continue;
      }
      options.push({
        key: `recipient:${recipient.id}`,
        name: recipient.name,
        recipient,
      });
      takenNames.add(normalizePersonName(recipient.name));
    }

    // Der Alarm-Empfänger hat Vorrang: Über ihn ist die Person eindeutig
    // identifiziert, über den Namen nur wahrscheinlich.
    for (const person of onDutyPersons(activePersons)) {
      const normalized = normalizePersonName(person.name);
      if (!normalized || takenNames.has(normalized)) continue;
      takenNames.add(normalized);
      options.push({ key: `person:${person.id}`, name: person.name });
    }
    return options;
  }, [alarms, crewAssignments, activePersons]);

  const participationLabel = useCallback(
    (participation: BlaulichtSmsRecipient['participation']) => {
      switch (participation) {
        case 'no':
          return t('statusDeclined');
        case 'pending':
          return t('statusPending');
        default:
          return t('statusNoAnswer');
      }
    },
    [t],
  );

  // Ein Eintrag entsteht über die Melder-ID, wenn es eine gibt — daran erkennt
  // `syncFromAlarms` die Person wieder, sobald sie im BlaulichtSMS-Alarm doch
  // noch zusagt. Aus der Personenliste gibt es keine; der Eintrag entsteht dann
  // wie eine Eingabe von Hand, aber mit der gepflegten Schreibweise, an der
  // `resolveDriver` ihn über den Namensvergleich wiederfindet.
  const addFromOption = useCallback(
    (option: CrewPersonOption) => {
      if (option.recipient) onAddRecipient(option.recipient);
      else onAddManual(option.name);
    },
    [onAddManual, onAddRecipient],
  );

  // Die Autocomplete liefert bei Auswahl aus der Liste das Options-Objekt, bei
  // Enter auf frei getippten Text (freeSolo) nur den String. Beides läuft
  // bewusst durch dieselbe Stelle statt über einen eigenen Enter-Handler am
  // Eingabefeld: Ein solcher Handler lief zusätzlich zur Auswahl von MUI und
  // legte den halb getippten Namen als zweite, manuelle Person an.
  //
  // Ein getippter Name, der eine angebotene Person trifft, wird über diese
  // angelegt statt aus dem Text — sonst fehlte die Melder-ID bzw. die
  // gepflegte Schreibweise. Verglichen wird über `normalizePersonName`, damit
  // „Berger Anna" auch „Anna Berger" trifft.
  const handleAddPerson = useCallback(
    (value: CrewPersonOption | string | null) => {
      if (!value) return;
      if (typeof value !== 'string') {
        addFromOption(value);
        setNewPersonName('');
        return;
      }
      const name = value.trim();
      if (!name) return;
      const normalized = normalizePersonName(name);
      const option = additionalPersonOptions.find(
        (o) => normalizePersonName(o.name) === normalized,
      );
      if (option) addFromOption(option);
      else onAddManual(name);
      setNewPersonName('');
    },
    [addFromOption, onAddManual, additionalPersonOptions],
  );

  return (
    <Autocomplete
      freeSolo
      size="small"
      sx={sx}
      options={additionalPersonOptions}
      getOptionLabel={(option) => (typeof option === 'string' ? option : option.name)}
      renderOption={(props, option) => (
        <li {...props} key={option.key}>
          {option.name} (
          {option.recipient
            ? participationLabel(option.recipient.participation)
            : t('fromPersonList')}
          )
        </li>
      )}
      value={null}
      inputValue={newPersonName}
      onInputChange={(_e, value) => setNewPersonName(value)}
      onChange={(_e, value) => {
        handleAddPerson(value);
      }}
      renderInput={(params) => (
        <TextField
          {...params}
          label={label ?? t('additionalPersons')}
          slotProps={{
            ...params.slotProps,
            htmlInput: {
              ...params.slotProps.htmlInput,
              // Ohne expliziten Hint leitet Chromium die Tastaturaktion
              // selbst ab: Es findet ein nachfolgendes fokussierbares
              // Element und wählt IME_ACTION_NEXT. Diese Aktion behandelt
              // der Browser intern — er setzt den Fokus weiter und schickt
              // *kein* Tastenereignis an die Seite. Enter erreichte den
              // Handler damit unter Android nie (#712).
              enterKeyHint: 'done',
            },
          }}
        />
      )}
    />
  );
}
