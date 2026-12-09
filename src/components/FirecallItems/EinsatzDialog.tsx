import AutoSnapshotIntervalSelect from '../inputs/AutoSnapshotIntervalSelect';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import FormControl from '@mui/material/FormControl';
import InputLabel from '@mui/material/InputLabel';
import Chip from '@mui/material/Chip';
import MenuItem from '@mui/material/MenuItem';
import Select, { SelectChangeEvent } from '@mui/material/Select';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import {
  arrayRemove,
  arrayUnion,
  collection,
  doc,
} from 'firebase/firestore';
import { useFormatter, useTranslations } from 'next-intl';
import {
  addDocLocal,
  setDocLocal,
  updateDocLocal,
} from '../../lib/firestoreClient';
import { StorageReference } from 'firebase/storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { GeoPositionObject } from '../../common/geo';
import { FIRECALL_ARTEN, FirecallArt } from '../../common/firecallArt';
import { parseTimestamp } from '../../common/time-format';
import { defaultPosition } from '../../hooks/constants';
import { selectDefaultGroupId } from '../../common/homeGroup';
import useFirebaseLogin from '../../hooks/useFirebaseLogin';
import useOnline from '../../hooks/useOnline';
import { useFirecallSelect } from '../../hooks/useFirecall';
import { firestore } from '../firebase/firebase';
import { Firecall, FIRECALL_COLLECTION_ID } from '../firebase/firestore';
import { useSnackbar } from '../providers/SnackbarProvider';
import MyDateTimePicker from '../inputs/DateTimePicker';
import AttachmentGallery from '../inputs/AttachmentGallery';
import FileUploader from '../inputs/FileUploader';
import Alert from '@mui/material/Alert';
import {
  getBlaulichtSmsAlarms,
  getFirecallsByAlarmIds,
  BlaulichtSmsAlarm,
} from '../../app/blaulicht-sms/actions';
import { getGroupsWithBlaulichtsmsConfig } from '../../app/blaulicht-sms/credentialsActions';
import { stripNullish } from '../../common/stripNullish';
import { withTimeout } from '../../lib/withTimeout';
import { findRelatedAlarms } from '../../common/alarmMatch';
import {
  buildFirecallFromAlarm,
  buildFirecallFromAlarms,
  buildNewFirecallPayload,
  createDefaultEinsatz,
  resetEinsatzToManual,
} from './einsatzDefaults';
import {
  findExistingFirecallsForAlarms,
  type ExistingFirecall,
} from './duplicateFirecallCheck';
import ConfirmDialog from '../dialogs/ConfirmDialog';

/** Höchstwartezeit der Duplikatsprüfung, danach wird trotzdem gespeichert. */
export const DUPLICATE_CHECK_TIMEOUT_MS = 8_000;

export interface EinsatzDialogOptions {
  onClose: (einsatz?: Firecall) => void;
  einsatz?: Firecall;
  position?: GeoPositionObject;
}

export default function EinsatzDialog({
  onClose,
  einsatz: einsatzDefault,
  position = defaultPosition,
}: EinsatzDialogOptions) {
  const [open, setOpen] = useState(true);
  const [einsatz, setEinsatz] = useState<Firecall>(
    einsatzDefault || createDefaultEinsatz()
  );
  const { email, myGroups, homeGroup } = useFirebaseLogin();
  const setFirecallId = useFirecallSelect();
  const showSnackbar = useSnackbar();
  const [saving, setSaving] = useState(false);
  const t = useTranslations();
  const format = useFormatter();

  const isNewEinsatz = !einsatzDefault;
  // Offline gehen Blaulicht-SMS-Import und Duplikatsprüfung nicht: Beide sind
  // Server Actions. Sie werden mit Hinweis übersprungen, der Einsatz lässt
  // sich trotzdem anlegen — er entsteht lokal und wird später übertragen.
  const online = useOnline();

  const [configuredGroups, setConfiguredGroups] = useState<string[]>([]);
  const [selectedGroup, setSelectedGroup] = useState<string>(einsatz.group ?? '');
  const [alarms, setAlarms] = useState<BlaulichtSmsAlarm[]>([]);
  const [alarmsLoading, setAlarmsLoading] = useState(false);
  const [duplicates, setDuplicates] = useState<ExistingFirecall[] | null>(null);
  const [selectedAlarmIds, setSelectedAlarmIds] = useState<string[]>(
    einsatzDefault?.blaulichtSmsAlarmIds ??
      (einsatzDefault?.blaulichtSmsAlarmId
        ? [einsatzDefault.blaulichtSmsAlarmId]
        : []),
  );

  // Ein Einsatz, der schon mit einem der ausgewählten Alarme verknüpft ist.
  // Der Dialog bietet dann an, die Alarmierung dort anzuhängen.
  const [relatedFirecall, setRelatedFirecall] =
    useState<ExistingFirecall | null>(null);
  // Vorbefüllter Entwurf (Seite „Blaulicht SMS“): Der gewählte Alarm wird beim
  // Laden der Liste um die zugehörigen Alarme ergänzt. Nur der Startwert zählt —
  // die Seite baut das Objekt bei jedem Rendern neu.
  const [draftAlarmId] = useState(
    einsatzDefault && !einsatzDefault.id
      ? einsatzDefault.blaulichtSmsAlarmId
      : undefined,
  );

  // Für welche Gruppe die Felder schon aus den Alarmen befüllt wurden. Lädt
  // der Effekt die Alarme erneut (Netzaussetzer, neu geladene Gruppenliste),
  // bleiben die inzwischen bearbeiteten Felder stehen; nur ein Wechsel der
  // Gruppe befüllt neu. Der Entwurf der Seite „Blaulicht SMS“ nur einmal.
  const autoFilledGroupRef = useRef<string | null>(null);
  const draftFilledRef = useRef(false);

  const applyAlarm = useCallback((alarm: BlaulichtSmsAlarm) => {
    setEinsatz((prev) => ({
      ...prev,
      ...buildFirecallFromAlarm(alarm),
    }));
  }, []);

  // Wählt einen Alarm samt der Alarme desselben Einsatzes aus und füllt die
  // Felder daraus (docs/blaulicht-sms.md).
  const applyRelatedAlarms = useCallback(
    (alarm: BlaulichtSmsAlarm, all: BlaulichtSmsAlarm[]) => {
      const related = findRelatedAlarms(alarm, all);
      setSelectedAlarmIds(related.map((a) => a.alarmId));
      setEinsatz((prev) => ({ ...prev, ...buildFirecallFromAlarms(related) }));
    },
    [],
  );

  // Load which groups have BlaulichtSMS credentials (once on dialog mount).
  // The server filters this list by the caller's group membership.
  // Offline nicht: Die Server Action hinge, bis der Ping die Verbindung
  // zurückmeldet — dann lädt der Effekt nach.
  useEffect(() => {
    if (!online) return;
    getGroupsWithBlaulichtsmsConfig()
      .then(setConfiguredGroups)
      .catch((err) =>
        console.error('Failed to load BlaulichtSMS configured groups:', err)
      );
  }, [online]);

  // For new Einsätze: default the group to the user's home group, otherwise
  // the first one the user is a member of, as soon as `myGroups` is
  // available. Avoids a hardcoded default that may not match the user's
  // permissions.
  useEffect(() => {
    if (!isNewEinsatz) return;
    if (einsatz.group) return;
    if (myGroups.length === 0) return;
    const defaultGroup = selectDefaultGroupId({
      groupIds: myGroups.map((g) => g.id).filter((id): id is string => !!id),
      homeGroup,
    });
    if (!defaultGroup) return;
    setEinsatz((prev) =>
      prev.group ? prev : { ...prev, group: defaultGroup },
    );
    setSelectedGroup((prev) => prev || defaultGroup);
  }, [isNewEinsatz, einsatz.group, myGroups, homeGroup]);

  // Fetch alarms when selected group changes and has credentials.
  // Whenever no fresh alarm gets auto-applied (group has no credentials,
  // or returned 0 alarms), clear any previously applied alarm data so the
  // dialog never carries stale BlaulichtSMS info from a different group.
  useEffect(() => {
    const shouldFetch =
      selectedGroup && configuredGroups.includes(selectedGroup);

    const clearStaleAlarmData = () => {
      if (!isNewEinsatz) return;
      setSelectedAlarmIds([]);
      setEinsatz((prev) =>
        prev.blaulichtSmsAlarmId ? resetEinsatzToManual(prev) : prev,
      );
    };

    const fetchAlarms = async () => {
      if (!shouldFetch) {
        setAlarms([]);
        clearStaleAlarmData();
        return;
      }
      setAlarmsLoading(true);
      try {
        const fetchedAlarms = await getBlaulichtSmsAlarms(selectedGroup);
        const sorted = [...fetchedAlarms].sort(
          (a, b) =>
            new Date(b.alarmDate).getTime() - new Date(a.alarmDate).getTime()
        );
        setAlarms(sorted);
        if (isNewEinsatz) {
          if (autoFilledGroupRef.current !== selectedGroup) {
            autoFilledGroupRef.current = selectedGroup;
            if (sorted.length > 0) {
              applyRelatedAlarms(sorted[0], sorted);
            } else {
              clearStaleAlarmData();
            }
          }
        } else if (draftAlarmId && !draftFilledRef.current) {
          const draftAlarm = sorted.find((a) => a.alarmId === draftAlarmId);
          if (draftAlarm) {
            draftFilledRef.current = true;
            applyRelatedAlarms(draftAlarm, sorted);
          }
        }
      } catch (err) {
        console.error('Failed to fetch BlaulichtSMS alarms:', err);
      } finally {
        setAlarmsLoading(false);
      }
    };

    fetchAlarms();
  }, [
    isNewEinsatz,
    selectedGroup,
    configuredGroups,
    applyRelatedAlarms,
    draftAlarmId,
  ]);

  // Gibt es zu einem der ausgewählten Alarme schon einen Einsatz? Nur beim
  // Anlegen und nur online (Server Action). Ein Fehler zeigt einfach keinen
  // Hinweis — die Duplikat-Warnung beim Speichern bleibt als Rückfall.
  const isDraft = !einsatz.id;
  const selectedAlarmKey = selectedAlarmIds.join(',');
  useEffect(() => {
    const ids = selectedAlarmKey ? selectedAlarmKey.split(',') : [];
    if (!isDraft || !online || ids.length === 0) {
      setRelatedFirecall(null);
      return;
    }
    let cancelled = false;
    withTimeout(
      getFirecallsByAlarmIds(ids),
      DUPLICATE_CHECK_TIMEOUT_MS,
      'getFirecallsByAlarmIds',
    )
      .then((byAlarmId) => {
        if (cancelled) return;
        // Nur Einsätze der gewählten Gruppe: Die Abfrage liefert auch
        // Einsätze, für die der Benutzer als Admin oder Gast berechtigt ist,
        // anhängen soll er aber nur dort, wo er den Einsatz anlegt.
        const [existing] = findExistingFirecallsForAlarms(
          ids,
          byAlarmId,
        ).filter((fc) => fc.group === selectedGroup);
        setRelatedFirecall(existing ?? null);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('Failed to look up related Einsätze:', err);
        setRelatedFirecall(null);
      });
    return () => {
      cancelled = true;
    };
  }, [isDraft, online, selectedAlarmKey, selectedGroup]);

  // Hängt die ausgewählten Alarme an den bestehenden Einsatz, statt einen
  // zweiten anzulegen. Lokal geschrieben, damit der Dialog nicht auf den
  // Server wartet (docs/offline-modus.md).
  const handleAddToRelatedFirecall = useCallback(() => {
    if (!relatedFirecall) return;
    updateDocLocal(doc(firestore, FIRECALL_COLLECTION_ID, relatedFirecall.id), {
      // Die schon verknüpften IDs mit: Bei einem alten Einsatz mit nur
      // `blaulichtSmsAlarmId` entsteht das Array erst hier.
      blaulichtSmsAlarmIds: arrayUnion(
        ...new Set([...(relatedFirecall.alarmIds ?? []), ...selectedAlarmIds]),
      ),
      updatedAt: new Date().toISOString(),
      updatedBy: email,
    });
    setFirecallId?.(relatedFirecall.id);
    showSnackbar(
      t('einsatzDialog.relatedFirecallAdded', { name: relatedFirecall.name }),
      'success',
    );
    setOpen(false);
    onClose({ ...einsatz, id: relatedFirecall.id, name: relatedFirecall.name });
  }, [
    relatedFirecall,
    selectedAlarmIds,
    email,
    setFirecallId,
    showSnackbar,
    t,
    onClose,
    einsatz,
  ]);

  const handleAlarmChange = useCallback(
    (event: SelectChangeEvent<string[]>) => {
      const value = event.target.value;
      const ids = typeof value === 'string' ? value.split(',') : value;
      setSelectedAlarmIds(ids);

      if (ids.length === 0) {
        if (isNewEinsatz) {
          setEinsatz((prev) => resetEinsatzToManual(prev));
        } else {
          setEinsatz((prev) => ({
            ...prev,
            blaulichtSmsAlarmId: undefined,
            blaulichtSmsAlarmIds: undefined,
          }));
        }
        return;
      }

      // First selected alarm fills the Einsatz fields (new Einsatz only).
      if (isNewEinsatz) {
        const primary = alarms.find((a) => a.alarmId === ids[0]);
        if (primary) applyAlarm(primary);
      }
      setEinsatz((prev) => ({
        ...prev,
        blaulichtSmsAlarmId: ids[0],
        blaulichtSmsAlarmIds: ids,
      }));
    },
    [alarms, applyAlarm, isNewEinsatz],
  );

  const handleFileUploadComplete = useCallback(
    async (refs: StorageReference[]) => {
      const newUrls = refs.map((r) => r.toString());
      // No successful uploads: nothing to persist (arrayUnion() with zero args
      // would throw). The FileUploader already surfaced the upload error.
      if (newUrls.length === 0) return;
      setEinsatz((prev) => ({
        ...prev,
        attachments: [...(prev.attachments || []), ...newUrls],
      }));
      if (einsatz.id) {
        try {
          // Lokal: Ablehnungen beim Synchronisieren meldet die Fehlerliste.
          setDocLocal(
            doc(firestore, FIRECALL_COLLECTION_ID, einsatz.id),
            { attachments: arrayUnion(...newUrls) },
            { merge: true }
          );
        } catch (err) {
          console.error('failed to persist attachments', err);
          setEinsatz((prev) => ({
            ...prev,
            attachments: prev.attachments?.filter(
              (u) => !newUrls.includes(u)
            ),
          }));
          showSnackbar(
            'Anhang konnte nicht gespeichert werden. Bitte erneut versuchen.',
            'error'
          );
        }
      }
    },
    [einsatz.id, showSnackbar]
  );

  const onChange =
    (field: string) => (event: React.ChangeEvent<HTMLInputElement>) => {
      setEinsatz((prev) => ({
        ...prev,
        [field]: event.target.value,
      }));
    };

  // Schreibt lokal und wartet nicht auf den Server: Offline kehrte ein
  // `await addDoc` nie zurück, der Dialog bliebe auf „Speichern…" stehen und
  // der neue Einsatz würde nie ausgewählt. Die ID entsteht auf dem Gerät.
  const saveEinsatz = useCallback(
    (fc: Firecall) => {
      if (fc.id) {
        // update
        const updatePayload = stripNullish({
          ...fc,
          updatedAt: new Date().toISOString(),
          updatedBy: email,
        });
        setDocLocal(
          doc(firestore, FIRECALL_COLLECTION_ID, fc.id),
          updatePayload,
          { merge: true }
        );
      } else {
        //save new
        const firecallData = buildNewFirecallPayload(
          { ...fc, art: fc.art ?? 'einsatz' },
          {
            user: email,
            lat: position.lat,
            lng: position.lng,
          },
        );
        const newDoc = addDocLocal(
          collection(firestore, FIRECALL_COLLECTION_ID),
          firecallData
        );
        if (setFirecallId) {
          setFirecallId(newDoc.id);
        }
      }
    },
    [email, position.lat, position.lng, setFirecallId]
  );

  // Persist the einsatz and close the dialog. Shared by the plain save path and
  // by the "create anyway" confirmation of the duplicate warning.
  const persistAndClose = useCallback(
    async (fc: Firecall) => {
      setSaving(true);
      try {
        saveEinsatz(fc);
        setOpen(false);
        onClose(fc);
      } catch (err) {
        console.error('Failed to save Einsatz:', err);
        showSnackbar(t('einsatzDialog.saveError'), 'error');
      } finally {
        setSaving(false);
      }
    },
    [saveEinsatz, onClose, showSnackbar, t],
  );

  // Before saving, check whether another firecall is already linked to the
  // selected alarm(s). Creating a second one splits crew, diary and
  // Kostenersatz across two documents, so the user has to confirm explicitly.
  const handleSaveClick = useCallback(async () => {
    if (selectedAlarmIds.length === 0) {
      await persistAndClose(einsatz);
      return;
    }

    // Offline gibt es keine Duplikatsprüfung (Server Action). Im Einsatz geht
    // das Anlegen vor — mit Hinweis, statt auf eine Zeitüberschreitung zu
    // warten.
    if (!online) {
      showSnackbar(t('einsatzDialog.offlineDuplicateCheckSkipped'), 'info');
      await persistAndClose(einsatz);
      return;
    }

    setSaving(true);
    let existing: ExistingFirecall[];
    try {
      // Der Verbindungsstatus kann bis zu einem Ping-Intervall alt sein; im
      // Funkloch hinge die Server Action sonst, bis der Browser aufgibt.
      const firecallsByAlarmId = await withTimeout(
        getFirecallsByAlarmIds(selectedAlarmIds),
        DUPLICATE_CHECK_TIMEOUT_MS,
        'getFirecallsByAlarmIds',
      );
      existing = findExistingFirecallsForAlarms(
        selectedAlarmIds,
        firecallsByAlarmId,
        einsatz.id,
      );
    } catch (err) {
      // A failed check must not block the Einsatz — warn and save anyway,
      // because during an operation getting the Einsatz created wins.
      console.error('Failed to check for existing Einsätze:', err);
      showSnackbar(t('einsatzDialog.duplicateCheckFailed'), 'warning');
      setSaving(false);
      await persistAndClose(einsatz);
      return;
    }
    setSaving(false);

    if (existing.length > 0) {
      setDuplicates(existing);
      return;
    }

    await persistAndClose(einsatz);
  }, [selectedAlarmIds, einsatz, online, persistAndClose, showSnackbar, t]);

  const handleChange = (event: SelectChangeEvent) => {
    const newGroup = event.target.value;
    setEinsatz((prev) => ({ ...prev, group: newGroup }));
    setSelectedGroup(newGroup);
  };

  return (
    <Dialog open={open} onClose={() => onClose()}>
      <DialogTitle>{t('einsatzDialog.title')}</DialogTitle>
      <DialogContent>
        <DialogContentText>{t('einsatzDialog.subtitleNew')}</DialogContentText>
        {!online && isNewEinsatz && (
          <Alert severity="info" sx={{ my: 1 }}>
            {t('einsatzDialog.offlineAlarmsSkipped')}
          </Alert>
        )}
        {relatedFirecall && (
          <Alert
            severity="warning"
            sx={{ my: 1 }}
            action={
              <Button
                color="inherit"
                size="small"
                onClick={handleAddToRelatedFirecall}
              >
                {t('einsatzDialog.relatedFirecallAdd', {
                  name: relatedFirecall.name,
                })}
              </Button>
            }
          >
            {t('einsatzDialog.relatedFirecallHint', {
              name: relatedFirecall.name,
            })}
          </Alert>
        )}
        {alarmsLoading && (
          <DialogContentText
            sx={{ display: 'flex', alignItems: 'center', gap: 1, my: 1 }}
          >
            <CircularProgress size={20} />
            {t('firecall.alarmsLoading')}
          </DialogContentText>
        )}
        {!alarmsLoading && alarms.length > 0 && (
          <FormControl fullWidth variant="standard" sx={{ mb: 1 }}>
            <InputLabel id="alarm-select-label">
              {t('firecall.alarmSelect')}
            </InputLabel>
            <Select
              labelId="alarm-select-label"
              id="alarm-select"
              multiple
              value={selectedAlarmIds}
              label={t('firecall.alarmSelect')}
              onChange={handleAlarmChange}
              renderValue={(selected) => (
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                  {(selected as string[]).map((id) => {
                    const a = alarms.find((x) => x.alarmId === id);
                    return (
                      <Chip
                        key={id}
                        size="small"
                        label={a ? a.alarmText : id}
                      />
                    );
                  })}
                </Box>
              )}
            >
              {alarms.map((alarm) => (
                <MenuItem key={alarm.alarmId} value={alarm.alarmId}>
                  {alarm.alarmText} (
                  {format.dateTime(new Date(alarm.alarmDate), {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })}
                  )
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        )}
        <TextField
          autoFocus
          margin="dense"
          id="name"
          label={t('firecall.fields.name')}
          type="text"
          fullWidth
          variant="standard"
          onChange={onChange('name')}
          value={einsatz.name}
          required
        />
        <FormControl fullWidth variant="standard" margin="dense">
          <InputLabel id="firecall-art-label">
            {t('firecall.fields.art')}
          </InputLabel>
          <Select
            labelId="firecall-art-label"
            id="firecall-art"
            value={einsatz.art ?? 'einsatz'}
            label={t('firecall.fields.art')}
            onChange={(e) =>
              setEinsatz((prev) => ({
                ...prev,
                art: e.target.value as FirecallArt,
              }))
            }
          >
            {FIRECALL_ARTEN.map((art) => (
              <MenuItem key={art} value={art}>
                {t(`firecallArt.${art}`)}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        <FormControl fullWidth variant="standard">
          <InputLabel id="firecall-group-label">
            {t('firecall.fields.group')}
          </InputLabel>
          <Select
            labelId="firecall-group-label"
            id="firecall-item-type"
            value={einsatz.group || ''}
            label={t('firecall.fields.group')}
            onChange={handleChange}
            required
          >
            {einsatz.group &&
              !myGroups.some((g) => g.id === einsatz.group) && (
                <MenuItem
                  key={`group-${einsatz.group}-readonly`}
                  value={einsatz.group}
                  disabled
                >
                  {t('firecall.noPermission', { group: einsatz.group })}
                </MenuItem>
              )}
            {myGroups.map((group) => (
              <MenuItem key={`group-${group.id}`} value={group.id}>
                {group.name}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        <TextField
          margin="dense"
          id="fw"
          label={t('firecall.fields.fw')}
          type="text"
          fullWidth
          variant="standard"
          onChange={onChange('fw')}
          value={einsatz.fw}
        />
        <MyDateTimePicker
          label={t('firecall.fields.alarmierung')}
          value={parseTimestamp(einsatz.date) || null}
          setValue={(newValue) => {
            setEinsatz({ ...einsatz, date: newValue?.toISOString() });
          }}
        ></MyDateTimePicker>
        <TextField
          margin="dense"
          id="description"
          label={t('firecall.fields.description')}
          type="text"
          fullWidth
          variant="standard"
          onChange={onChange('description')}
          value={einsatz.description}
        />
        <MyDateTimePicker
          label={t('firecall.fields.eintreffen')}
          setValue={(newValue) => {
            setEinsatz({ ...einsatz, eintreffen: newValue?.toISOString() });
          }}
          value={parseTimestamp(einsatz.eintreffen) || null}
        />
        <MyDateTimePicker
          label={t('firecall.fields.abruecken')}
          setValue={(newValue) => {
            setEinsatz({ ...einsatz, abruecken: newValue?.toISOString() });
          }}
          value={parseTimestamp(einsatz.abruecken) || null}
        />
        <AutoSnapshotIntervalSelect
          value={einsatz.autoSnapshotInterval}
          onChange={(value) => {
            setEinsatz((prev) => ({ ...prev, autoSnapshotInterval: value }));
          }}
        />
        {einsatz.id && (
          <>
            <Typography variant="subtitle2" sx={{ mt: 2, mb: 1 }}>
              {t('firecall.fields.attachments')}
            </Typography>
            <FileUploader
              onFileUploadComplete={handleFileUploadComplete}
              offlineTarget={{
                docPath: `${FIRECALL_COLLECTION_ID}/${einsatz.id}`,
                field: 'attachments',
              }}
            />
            <Box sx={{ mt: 1 }}>
              <AttachmentGallery
                urls={einsatz.attachments ?? []}
                edit
                tileSize={96}
                onDelete={async (deletedUrl) => {
                  setEinsatz((prev) => ({
                    ...prev,
                    attachments: prev.attachments?.filter(
                      (u) => u !== deletedUrl
                    ),
                  }));
                  if (einsatz.id) {
                    setDocLocal(
                      doc(firestore, FIRECALL_COLLECTION_ID, einsatz.id),
                      { attachments: arrayRemove(deletedUrl) },
                      { merge: true }
                    );
                  }
                }}
              />
            </Box>
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button
          color="warning"
          onClick={() => {
            setOpen(false);
            onClose();
          }}
        >
          {t('common.cancel')}
        </Button>
        <Button
          disabled={!einsatz.name || !einsatz.group || saving}
          onClick={handleSaveClick}
        >
          {saving
            ? t('common.saving')
            : einsatz.id
              ? t('common.update')
              : t('common.add')}
        </Button>
      </DialogActions>

      {duplicates && (
        <ConfirmDialog
          title={t('einsatzDialog.duplicateTitle')}
          text={t('einsatzDialog.duplicateText', {
            names: duplicates.map((d) => d.name).join(', '),
          })}
          yes={t('einsatzDialog.duplicateConfirm')}
          no={t('common.cancel')}
          onConfirm={(confirmed) => {
            setDuplicates(null);
            if (confirmed) {
              persistAndClose(einsatz);
            }
          }}
        />
      )}
    </Dialog>
  );
}
