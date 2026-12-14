'use client';

import AddIcon from '@mui/icons-material/Add';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ClearIcon from '@mui/icons-material/Clear';
import DeleteIcon from '@mui/icons-material/Delete';
import RestoreIcon from '@mui/icons-material/Restore';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Breadcrumbs from '@mui/material/Breadcrumbs';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import Container from '@mui/material/Container';
import IconButton from '@mui/material/IconButton';
import MuiLink from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { saveCrewFunktionen } from '../../app/groups/crewFunktionenActions';
import {
  BUILTIN_CREW_FUNKTIONEN,
  crewFunktionChipSx,
  CrewFunktionDef,
  newCustomFunktionId,
} from '../../common/crewFunktionen';
import useFirebaseLogin from '../../hooks/useFirebaseLogin';
import useGroupCrewFunktionen from '../../hooks/useGroupCrewFunktionen';
import { useCan } from '../../hooks/usePermissions';
import MonitorGroupSwitcher from '../monitor/MonitorGroupSwitcher';
import { useSnackbar } from '../providers/SnackbarProvider';

type ColorKey = 'backgroundColor' | 'color' | 'borderColor';

/**
 * Eine Farbe oder keine: ohne Wert bleibt die Standardfarbe des Chips. Das
 * native Farbfeld kennt kein „leer", deshalb ein eigenes X.
 */
function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string | undefined;
  onChange: (value: string | undefined) => void;
}) {
  const t = useTranslations('crewFunktionenAdmin');
  return (
    <Stack direction="row" sx={{ alignItems: 'center' }}>
      <Box
        component="input"
        type="color"
        aria-label={label}
        value={value ?? '#9e9e9e'}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value)}
        sx={{
          width: 40,
          height: 32,
          p: 0,
          border: 0,
          bgcolor: 'transparent',
          cursor: 'pointer',
          opacity: value ? 1 : 0.3,
        }}
      />
      {value ? (
        <Tooltip title={t('noColor')}>
          <IconButton size="small" aria-label={t('noColor')} onClick={() => onChange(undefined)}>
            <ClearIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      ) : (
        <Box sx={{ width: 30 }} />
      )}
    </Stack>
  );
}

/**
 * Funktionen der Besatzung einer Gruppe: Kürzel, Name, Farben, Reihenfolge,
 * Ausblenden und eigene Funktionen (docs/monitor-einbindung.md, „Funktionen
 * der Besatzung"). Gilt für Besatzungs-Board, Einteilung, Fahrzeug-Popup
 * und Monitor. Recht: `gruppe.manage`.
 */
export default function CrewFunktionenAdmin({ groupId }: { groupId: string }) {
  const t = useTranslations('crewFunktionenAdmin');
  const tGroups = useTranslations('groups');
  const canManage = useCan(groupId, 'gruppe.manage');
  const { myGroups } = useFirebaseLogin();
  const showSnackbar = useSnackbar();
  const loaded = useGroupCrewFunktionen(groupId);
  // Bearbeitet wird ein Entwurf; bis zur ersten Änderung zeigt die Seite
  // den gespeicherten Stand laufend an.
  const [draft, setDraft] = useState<CrewFunktionDef[]>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const list = draft ?? loaded;
  const groupName = myGroups.find((g) => g.id === groupId)?.name ?? groupId;

  const update = (index: number, patch: Partial<CrewFunktionDef>) =>
    setDraft(list.map((f, i) => (i === index ? { ...f, ...patch } : f)));
  const move = (index: number, delta: number) => {
    const next = [...list];
    const [entry] = next.splice(index, 1);
    next.splice(index + delta, 0, entry);
    setDraft(next);
  };
  const add = () =>
    setDraft([
      ...list,
      {
        id: newCustomFunktionId(list.map((f) => f.id)),
        name: '',
        shortForm: '',
        builtin: false,
      },
    ]);

  const invalid = list.some((f) => !f.name.trim() || !f.shortForm.trim());

  const save = async () => {
    setSaving(true);
    setError(undefined);
    const result = await saveCrewFunktionen({ groupId, funktionen: list });
    setSaving(false);
    if (result.success) {
      setDraft(undefined);
      showSnackbar(t('saved'), 'success');
    } else {
      setError(t('saveFailed'));
    }
  };

  const header = (
    <Stack
      direction="row"
      spacing={2}
      sx={{ alignItems: 'center', mb: 1, flexWrap: 'wrap', rowGap: 1 }}
    >
      <Typography variant="h4" sx={{ flex: 1 }}>
        {t('title')}
      </Typography>
      <MonitorGroupSwitcher groupId={groupId} section="funktionen" />
    </Stack>
  );

  if (!canManage) {
    return (
      <Container maxWidth="lg" sx={{ py: 3 }}>
        {header}
        <Typography color="text.secondary">{t('noAccess')}</Typography>
      </Container>
    );
  }

  return (
    <Container maxWidth="lg" sx={{ py: 3 }}>
      <Breadcrumbs sx={{ mb: 2 }} aria-label={tGroups('breadcrumbs')}>
        <Typography color="text.secondary">{tGroups('title')}</Typography>
        <MuiLink component={Link} href={`/groups/${encodeURIComponent(groupId)}`} underline="hover">
          {groupName}
        </MuiLink>
        <Typography>{t('title')}</Typography>
      </Breadcrumbs>
      {header}
      <Typography color="text.secondary" sx={{ mb: 2 }}>
        {t('intro', { group: groupName })}
      </Typography>
      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(undefined)}>
          {error}
        </Alert>
      )}

      <TableContainer component={Paper} variant="outlined">
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>{t('cols.preview')}</TableCell>
              <TableCell>{t('cols.shortForm')}</TableCell>
              <TableCell>{t('cols.name')}</TableCell>
              <TableCell>{t('cols.backgroundColor')}</TableCell>
              <TableCell>{t('cols.color')}</TableCell>
              <TableCell>{t('cols.borderColor')}</TableCell>
              <TableCell>{t('cols.hidden')}</TableCell>
              <TableCell align="right">{t('cols.actions')}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {list.map((f, index) => (
              <TableRow
                key={f.id}
                data-testid="crew-funktion-row"
                sx={{ opacity: f.hidden ? 0.5 : 1 }}
              >
                <TableCell>
                  <Chip
                    size="small"
                    label={f.shortForm || '?'}
                    sx={{ borderRadius: 1, minWidth: 44, ...crewFunktionChipSx(f) }}
                  />
                </TableCell>
                <TableCell>
                  <TextField
                    size="small"
                    value={f.shortForm}
                    onChange={(e) => update(index, { shortForm: e.target.value })}
                    error={!f.shortForm.trim()}
                    slotProps={{ htmlInput: { 'aria-label': t('cols.shortForm'), maxLength: 6 } }}
                    sx={{ width: '6rem' }}
                  />
                </TableCell>
                <TableCell>
                  <TextField
                    size="small"
                    value={f.name}
                    onChange={(e) => update(index, { name: e.target.value })}
                    error={!f.name.trim()}
                    slotProps={{ htmlInput: { 'aria-label': t('cols.name'), maxLength: 60 } }}
                  />
                </TableCell>
                {(['backgroundColor', 'color', 'borderColor'] as ColorKey[]).map((key) => (
                  <TableCell key={key}>
                    <ColorField
                      label={t(`cols.${key}`)}
                      value={f[key]}
                      onChange={(value) => update(index, { [key]: value })}
                    />
                  </TableCell>
                ))}
                <TableCell>
                  <Checkbox
                    checked={!!f.hidden}
                    onChange={(e) => update(index, { hidden: e.target.checked || undefined })}
                    slotProps={{ input: { 'aria-label': t('cols.hidden') } }}
                  />
                </TableCell>
                <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                  <IconButton
                    size="small"
                    aria-label={t('up')}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUpwardIcon fontSize="small" />
                  </IconButton>
                  <IconButton
                    size="small"
                    aria-label={t('down')}
                    disabled={index === list.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDownwardIcon fontSize="small" />
                  </IconButton>
                  {f.builtin ? (
                    <Box component="span" sx={{ display: 'inline-block', width: 34 }} />
                  ) : (
                    <IconButton
                      size="small"
                      color="error"
                      aria-label={t('delete')}
                      onClick={() => setDraft(list.filter((_, i) => i !== index))}
                    >
                      <DeleteIcon fontSize="small" />
                    </IconButton>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
        {t('builtinHint')}
      </Typography>

      <Stack direction="row" spacing={1} sx={{ mt: 2, flexWrap: 'wrap', rowGap: 1 }}>
        <Button startIcon={<AddIcon />} onClick={add}>
          {t('add')}
        </Button>
        <Button
          startIcon={<RestoreIcon />}
          onClick={() => setDraft(BUILTIN_CREW_FUNKTIONEN.map((f) => ({ ...f })))}
        >
          {t('reset')}
        </Button>
        <Box sx={{ flex: 1 }} />
        {draft && (
          <Button onClick={() => setDraft(undefined)} disabled={saving}>
            {t('discard')}
          </Button>
        )}
        <Button variant="contained" onClick={save} disabled={!draft || invalid || saving}>
          {t('save')}
        </Button>
      </Stack>
    </Container>
  );
}
