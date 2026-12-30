'use client';

import AddIcon from '@mui/icons-material/Add';
import GroupsIcon from '@mui/icons-material/Groups';
import LocalShippingIcon from '@mui/icons-material/LocalShipping';
import Autocomplete, { createFilterOptions } from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import FormControlLabel from '@mui/material/FormControlLabel';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import { useTranslations } from 'next-intl';
import { FormEvent, useCallback, useMemo, useRef, useState } from 'react';
import { BURGENLAND_LOCALITIES } from '../../common/burgenlandLocalities';
import { catalogueKategorie } from '../../common/vehicle-utils';
import useFirecall from '../../hooks/useFirecall';
import useFirecallItemAdd from '../../hooks/useFirecallItemAdd';
import { useKostenersatzVehicles } from '../../hooks/useKostenersatzVehicles';
import { DEFAULT_EINSATZ_FW } from '../FirecallItems/einsatzDefaults';
import VehicleQuickAddChips from '../FirecallItems/VehicleQuickAddChips';
import {
  FirecallItem,
  Fzg,
  TacticalUnit,
  TACTICAL_UNIT_LABELS,
  TACTICAL_UNIT_TYPES,
  TacticalUnitType,
} from '../firebase/firestore';
import { useSnackbar } from '../providers/SnackbarProvider';
import {
  buildQuickAddItem,
  collectFwOptions,
  findPlatoon,
  platoonName,
  QuickAddKind,
  splitVehicleNames,
} from './quick-add-utils';

// Ohne expliziten Hint wählt Chromium unter Android IME_ACTION_NEXT, behandelt
// die Aktion selbst und schickt kein Tastenereignis — Enter erreichte das
// Formular dann nie (vgl. #712 im Personal-Board).
const ENTER_HINT = { enterKeyHint: 'done' } as const;

// Own brigade and those in the firecall come first; the rest is found by typing.
const filterFwOptions = createFilterOptions<string>({ limit: 30 });

/**
 * Schnelleingabe für weitere Kräfte auf der Seite „Einsatzmittel".
 *
 * Eine Zeile statt eines Dialogs: Bezeichnung tippen, Enter — das Element
 * steht im Einsatz und der Fokus wieder auf der Bezeichnung. Feuerwehr,
 * Fremd-Schalter und „eingetroffen" bleiben stehen, weil nachrückende Kräfte
 * meist mehrere Fahrzeuge derselben Organisation sind. Alles Weitere
 * (Alarmierungszeit, Beschreibung, Position) bleibt dem Bearbeiten-Dialog.
 */
export default function EinsatzmittelQuickAdd({ items }: { items: FirecallItem[] }) {
  const t = useTranslations('einsatzmittel.quickAdd');
  const firecall = useFirecall();
  const addFirecallItem = useFirecallItemAdd();
  const showSnackbar = useSnackbar();
  const { vehicles: fleet } = useKostenersatzVehicles();
  const nameInputRef = useRef<HTMLInputElement>(null);

  const ownFw = firecall?.fw || DEFAULT_EINSATZ_FW;

  const [kind, setKind] = useState<QuickAddKind>('vehicle');
  const [name, setName] = useState('');
  // Bewusst leer: Im Einsatz kommen genauso Nachbarwehren und andere
  // Organisationen — die eigene Feuerwehr steht als erster Vorschlag in der Liste.
  const [fw, setFw] = useState('');
  const [strength, setStrength] = useState('');
  const [ats, setAts] = useState('');
  const [unitType, setUnitType] = useState<TacticalUnitType>('zug');
  // „Fremd" heißt Fremdorganisation (Rettung, Polizei …) — eine Nachbarwehr ist
  // es nicht. Deshalb aus, bis jemand den Schalter anklickt.
  const [fremd, setFremd] = useState(false);
  const [arrived, setArrived] = useState(true);
  // Die Einheit, unter der neue Fahrzeuge angelegt werden. Bleibt stehen wie
  // die Feuerwehr: Meist folgen einer Einheit mehrere Fahrzeuge.
  const [tacticalUnitId, setTacticalUnitId] = useState('');
  // Eine eben angelegte Einheit steht erst nach dem Snapshot in `items` —
  // bis dahin hält sie die Auswahl selbst.
  const [pendingUnit, setPendingUnit] = useState<TacticalUnit>();
  // Several vehicles at once: put them under a platoon of their brigade.
  const [asPlatoon, setAsPlatoon] = useState(false);
  // While a list is being written a second Enter would add it twice.
  const busyRef = useRef(false);

  const vehicleNames = useMemo(
    () => (kind === 'vehicle' ? splitVehicleNames(name) : []),
    [kind, name],
  );
  const multiple = vehicleNames.length > 1;

  // Beim Wechsel auf „Fahrzeug" beginnt die Feuerwehr wieder leer.
  const switchKind = useCallback((value: QuickAddKind) => {
    setKind(value);
    if (value === 'vehicle') {
      setFw('');
      setFremd(false);
    }
  }, []);

  const fwOptions = useMemo(
    () => collectFwOptions(items, ownFw, BURGENLAND_LOCALITIES),
    [items, ownFw],
  );
  const nameOptions = useMemo(
    () => (kind === 'vehicle' ? fleet.map((v) => v.name) : []),
    [fleet, kind],
  );
  const units = useMemo(() => {
    const list = items.filter((i): i is TacticalUnit => i.type === 'tacticalUnit' && !!i.id);
    if (pendingUnit && !list.some((u) => u.id === pendingUnit.id)) {
      list.push(pendingUnit);
    }
    return list.sort((a, b) => a.name.localeCompare(b.name, 'de'));
  }, [items, pendingUnit]);
  const existingOwnVehicleNames = useMemo(
    () => items.filter((i) => i.type === 'vehicle' && (i as Fzg).fw === ownFw).map((i) => i.name),
    [items, ownFw],
  );

  const add = useCallback(
    async (overrides: {
      name: string;
      fw?: string;
      fremd?: boolean;
      strength?: string;
      ats?: string;
      tacticalUnitId?: string;
      /** The caller reports several vehicles in one message. */
      silent?: boolean;
    }) => {
      const item = buildQuickAddItem(
        {
          kind,
          name: overrides.name,
          fw: overrides.fw ?? fw,
          strength: overrides.strength ?? strength,
          ats: overrides.ats ?? ats,
          unitType,
          fremd: overrides.fremd ?? fremd,
          arrived,
          tacticalUnitId: overrides.tacticalUnitId ?? tacticalUnitId,
        },
        {
          now: new Date(),
          lat: firecall?.lat ?? 0,
          lng: firecall?.lng ?? 0,
        },
      );
      if (!item) return false;
      // Die Art aus dem Katalog: Anhänger und Aufbauten nehmen keine Besatzung auf.
      if (item.type === 'vehicle' && !(item as Fzg).kategorie) {
        Object.assign(item, catalogueKategorie(fleet, item.name));
      }
      let id: string | undefined;
      try {
        id = (await addFirecallItem(item))?.id;
      } catch {
        // Die Meldung zeigt `useFirecallItemAdd` selbst.
        return false;
      }
      if (!overrides.silent) showSnackbar(t('added', { name: item.name }), 'success');
      // Nach einer Einheit kommen ihre Fahrzeuge: gleich auf „Fahrzeug" unter
      // der neuen Einheit umschalten.
      if (item.type === 'tacticalUnit' && id) {
        setPendingUnit({ ...item, id } as TacticalUnit);
        setTacticalUnitId(id);
        switchKind('vehicle');
      }
      return true;
    },
    [
      addFirecallItem,
      arrived,
      ats,
      firecall,
      fleet,
      fremd,
      fw,
      kind,
      showSnackbar,
      strength,
      switchKind,
      t,
      tacticalUnitId,
      unitType,
    ],
  );

  /**
   * The platoon of the brigade: an existing one of that name, so vehicles
   * arriving later join it, otherwise a new one under the chosen unit.
   */
  const ensurePlatoon = useCallback(async (): Promise<string | undefined> => {
    const unitName = platoonName(fw);
    const existing = findPlatoon(units, unitName);
    if (existing) return existing.id;
    const item = buildQuickAddItem(
      {
        kind: 'tacticalUnit',
        name: unitName,
        fw: '',
        strength: '',
        ats: '',
        unitType: 'zug',
        fremd: false,
        arrived,
        tacticalUnitId,
      },
      { now: new Date(), lat: firecall?.lat ?? 0, lng: firecall?.lng ?? 0 },
    );
    if (!item) return undefined;
    try {
      const id = (await addFirecallItem(item))?.id;
      if (id) setPendingUnit({ ...item, id } as TacticalUnit);
      return id;
    } catch {
      // `useFirecallItemAdd` shows the message.
      return undefined;
    }
  }, [addFirecallItem, arrived, firecall, fw, tacticalUnitId, units]);

  const addSeveral = useCallback(async () => {
    let platoonId: string | undefined;
    if (asPlatoon && fw.trim()) {
      platoonId = await ensurePlatoon();
      // Nothing written yet: keep the input for another try.
      if (!platoonId) return;
    }
    // One after the other, so the diary lists them in the order typed.
    for (const [index, vehicleName] of vehicleNames.entries()) {
      const added = await add({
        name: vehicleName,
        strength: '',
        ats: '',
        tacticalUnitId: platoonId,
        silent: true,
      });
      if (!added) {
        setName(vehicleNames.slice(index).join(', '));
        return;
      }
    }
    showSnackbar(t('addedSeveral', { count: vehicleNames.length }), 'success');
    setName('');
    setStrength('');
    setAts('');
  }, [add, asPlatoon, ensurePlatoon, fw, showSnackbar, t, vehicleNames]);

  const handleSubmit = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      if (busyRef.current) return;
      busyRef.current = true;
      try {
        if (multiple) {
          await addSeveral();
        } else if (await add({ name: vehicleNames[0] ?? name })) {
          setName('');
          setStrength('');
          setAts('');
        }
      } finally {
        busyRef.current = false;
      }
      nameInputRef.current?.focus();
    },
    [add, addSeveral, multiple, name, vehicleNames],
  );

  // Die Chips legen die eigenen Fahrzeuge mit einem Klick an — immer als
  // eigene Kräfte, auch wenn im Feld gerade eine Nachbarwehr steht, und ohne
  // die Stärke, die womöglich schon für das nächste Fahrzeug getippt ist.
  const handleChip = useCallback(
    (vehicleName: string) => {
      void add({
        name: vehicleName,
        fw: ownFw,
        fremd: false,
        strength: '',
        ats: '',
      });
    },
    [add, ownFw],
  );

  return (
    <Paper variant="outlined" sx={{ p: 1.5, mb: 3 }}>
      <Box
        component="form"
        onSubmit={handleSubmit}
        aria-label={t('title')}
        sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}
      >
        <ToggleButtonGroup
          exclusive
          size="small"
          value={kind}
          onChange={(_, value: QuickAddKind | null) => {
            if (value) switchKind(value);
          }}
        >
          <ToggleButton value="vehicle">
            <LocalShippingIcon fontSize="small" sx={{ mr: 0.5 }} />
            {t('vehicle')}
          </ToggleButton>
          <ToggleButton value="tacticalUnit">
            <GroupsIcon fontSize="small" sx={{ mr: 0.5 }} />
            {t('tacticalUnit')}
          </ToggleButton>
        </ToggleButtonGroup>

        <Autocomplete
          freeSolo
          size="small"
          options={nameOptions}
          inputValue={name}
          onInputChange={(_, value) => setName(value)}
          sx={{ flex: '2 1 180px' }}
          renderInput={(params) => (
            <TextField
              {...params}
              label={t('name')}
              placeholder={kind === 'vehicle' ? t('namePlaceholder') : undefined}
              inputRef={nameInputRef}
              slotProps={{
                ...params.slotProps,
                htmlInput: { ...params.slotProps.htmlInput, ...ENTER_HINT },
              }}
            />
          )}
        />

        {kind === 'tacticalUnit' && (
          <TextField
            select
            size="small"
            label={t('unitType')}
            value={unitType}
            onChange={(e) => setUnitType(e.target.value as TacticalUnitType)}
            sx={{ flex: '0 1 140px' }}
          >
            {TACTICAL_UNIT_TYPES.map((type) => (
              <MenuItem key={type} value={type}>
                {TACTICAL_UNIT_LABELS[type]}
              </MenuItem>
            ))}
          </TextField>
        )}

        {/* Am Fahrzeug die Einheit, an der Einheit die darüber — dieselbe
            Auswahl, damit eine Bereitschaft und ihre Züge hintereinander
            entstehen. */}
        {units.length > 0 && (
          <TextField
            select
            size="small"
            label={kind === 'vehicle' ? t('unit') : t('parentUnit')}
            value={tacticalUnitId}
            onChange={(e) => setTacticalUnitId(e.target.value)}
            sx={{ flex: '1 1 160px' }}
            // `displayEmpty` zeigt „keine Einheit" im Feld — das Label muss
            // dann oben am Rahmen stehen, sonst liegen beide Texte übereinander.
            slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
          >
            <MenuItem value="">
              <em>{t('noUnit')}</em>
            </MenuItem>
            {units.map((u) => (
              <MenuItem key={u.id} value={u.id}>
                {u.name}
              </MenuItem>
            ))}
          </TextField>
        )}

        {kind === 'vehicle' && (
          <Autocomplete
            freeSolo
            size="small"
            options={fwOptions}
            filterOptions={filterFwOptions}
            inputValue={fw}
            onInputChange={(_, value) => {
              setFw(value);
            }}
            sx={{ flex: '2 1 180px' }}
            renderInput={(params) => (
              <TextField
                {...params}
                label={t('fw')}
                slotProps={{
                  ...params.slotProps,
                  htmlInput: { ...params.slotProps.htmlInput, ...ENTER_HINT },
                }}
              />
            )}
          />
        )}

        <TextField
          size="small"
          label={kind === 'vehicle' ? t('crew') : t('strength')}
          placeholder={kind === 'vehicle' ? '8' : '1:8'}
          value={multiple ? '' : strength}
          disabled={multiple}
          onChange={(e) => setStrength(e.target.value)}
          sx={{ flex: '0 1 120px' }}
          slotProps={{ htmlInput: ENTER_HINT }}
        />

        <TextField
          size="small"
          label={t('ats')}
          value={multiple ? '' : ats}
          disabled={multiple}
          onChange={(e) => setAts(e.target.value)}
          sx={{ flex: '0 1 80px' }}
          slotProps={{ htmlInput: { ...ENTER_HINT, inputMode: 'numeric' } }}
        />

        {kind === 'vehicle' && (
          <FormControlLabel
            control={
              <Checkbox
                size="small"
                checked={fremd}
                onChange={(e) => setFremd(e.target.checked)}
              />
            }
            label={t('fremd')}
          />
        )}

        <FormControlLabel
          control={
            <Checkbox
              size="small"
              checked={arrived}
              onChange={(e) => setArrived(e.target.checked)}
            />
          }
          label={t('arrived')}
        />

        {multiple && (
          <FormControlLabel
            control={
              <Checkbox
                size="small"
                checked={asPlatoon && !!fw.trim()}
                // The platoon is named after the brigade.
                disabled={!fw.trim()}
                onChange={(e) => setAsPlatoon(e.target.checked)}
              />
            }
            label={
              fw.trim()
                ? t('asPlatoon', { name: platoonName(fw) })
                : t('asPlatoonNeedsFw')
            }
          />
        )}

        <Button
          type="submit"
          variant="contained"
          startIcon={<AddIcon />}
          disabled={kind === 'vehicle' ? vehicleNames.length === 0 : !name.trim()}
        >
          {multiple ? t('addSeveral', { count: vehicleNames.length }) : t('add')}
        </Button>
      </Box>

      {kind === 'vehicle' && (
        <VehicleQuickAddChips
          selectedNames={[]}
          existingNames={existingOwnVehicleNames}
          onToggle={handleChip}
        />
      )}
    </Paper>
  );
}
