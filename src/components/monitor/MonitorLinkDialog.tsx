'use client';

import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormGroup from '@mui/material/FormGroup';
import FormLabel from '@mui/material/FormLabel';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { LOCALE_LABELS } from '../../i18n/config';
import {
  DEFAULT_MONITOR_CONFIG,
  MONITOR_BASE_LAYER_KEYS,
  MONITOR_DETAIL_SECTIONS,
  MONITOR_FONT_SCALE_MAX,
  MONITOR_FONT_SCALE_MIN,
  MONITOR_LANGUAGES,
  MONITOR_MAP_OVERLAYS,
  MONITOR_MAX_AGE_HOURS_MAX,
  MONITOR_MAX_AGE_HOURS_MIN,
  MONITOR_NAME_MAX_LENGTH,
  MONITOR_THEMES,
  MONITOR_VIEWS,
  MONITOR_WMS_LAYER_KEYS,
  MONITOR_ZOOM_MAX,
  MONITOR_ZOOM_MIN,
  MonitorConfig,
  MonitorDetailSection,
  normalizeMonitorLinkConfig,
} from '../../common/monitorLink';
import { availableLayers, overlayLayers } from '../Map/tiles';

const FONT_SCALES = [0.75, 1, 1.25, 1.5, 1.75, 2].filter(
  (v) => v >= MONITOR_FONT_SCALE_MIN && v <= MONITOR_FONT_SCALE_MAX,
);

const ZOOM_LEVELS = Array.from(
  { length: MONITOR_ZOOM_MAX - MONITOR_ZOOM_MIN + 1 },
  (_, i) => MONITOR_ZOOM_MIN + i,
);

const MAX_AGE_CHOICES = [1, 2, 4, 6, 12, 24, 48, 72].filter(
  (h) => h >= MONITOR_MAX_AGE_HOURS_MIN && h <= MONITOR_MAX_AGE_HOURS_MAX,
);

export interface MonitorLinkDialogValue {
  name: string;
  config: MonitorConfig;
}

function toggle<T>(list: T[], value: T, on: boolean): T[] {
  return on
    ? list.includes(value)
      ? list
      : [...list, value]
    : list.filter((entry) => entry !== value);
}

export default function MonitorLinkDialog({
  initial,
  onClose,
  onSave,
}: {
  initial?: MonitorLinkDialogValue;
  onClose: () => void;
  onSave: (value: MonitorLinkDialogValue) => Promise<void>;
}) {
  const t = useTranslations('monitorAdmin');
  const [name, setName] = useState(initial?.name ?? '');
  const [config, setConfig] = useState<MonitorConfig>(
    initial?.config ?? DEFAULT_MONITOR_CONFIG,
  );
  const [busy, setBusy] = useState(false);

  const update = (patch: (c: MonitorConfig) => MonitorConfig) =>
    setConfig((c) => normalizeMonitorLinkConfig(patch(c)));

  // Abschnitte in der gewählten Reihenfolge, danach die abgewählten.
  const sectionOrder: MonitorDetailSection[] = [
    ...config.details.sections,
    ...MONITOR_DETAIL_SECTIONS.filter((s) => !config.details.sections.includes(s)),
  ];
  const moveSection = (section: MonitorDetailSection, delta: number) =>
    update((c) => {
      const sections = [...c.details.sections];
      const from = sections.indexOf(section);
      const to = from + delta;
      if (from < 0 || to < 0 || to >= sections.length) return c;
      [sections[from], sections[to]] = [sections[to], sections[from]];
      return { ...c, details: { ...c.details, sections } };
    });

  const handleSave = async () => {
    setBusy(true);
    try {
      await onSave({ name: name.trim(), config });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>
        {initial ? t('dialogTitleEdit') : t('dialogTitleNew')}
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField
            label={t('name')}
            helperText={t('nameHelp')}
            value={name}
            onChange={(e) => setName(e.target.value)}
            slotProps={{ htmlInput: { maxLength: MONITOR_NAME_MAX_LENGTH } }}
            autoFocus
            required
          />

          <div>
            <FormLabel>{t('view')}</FormLabel>
            <ToggleButtonGroup
              exclusive
              fullWidth
              size="small"
              value={config.view}
              onChange={(_, view) => view && update((c) => ({ ...c, view }))}
              sx={{ mt: 0.5 }}
            >
              {MONITOR_VIEWS.map((view) => (
                <ToggleButton key={view} value={view}>
                  {t(`views.${view}`)}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
          </div>

          <Divider />

          {config.view === 'map' ? (
            <>
              <Typography variant="subtitle1">{t('mapSection')}</Typography>
              <TextField
                select
                label={t('baseLayer')}
                value={config.map.baseLayer}
                onChange={(e) =>
                  update((c) => ({
                    ...c,
                    map: { ...c.map, baseLayer: e.target.value },
                  }))
                }
              >
                {MONITOR_BASE_LAYER_KEYS.map((key) => (
                  <MenuItem key={key} value={key}>
                    {availableLayers[key]?.name ?? key}
                  </MenuItem>
                ))}
              </TextField>
              <FormGroup>
                <FormLabel>{t('overlays')}</FormLabel>
                {MONITOR_MAP_OVERLAYS.map((overlay) => (
                  <FormControlLabel
                    key={overlay}
                    control={
                      <Checkbox
                        checked={config.map.overlays.includes(overlay)}
                        onChange={(e) =>
                          update((c) => ({
                            ...c,
                            map: {
                              ...c.map,
                              overlays: toggle(c.map.overlays, overlay, e.target.checked),
                            },
                          }))
                        }
                      />
                    }
                    label={t(`overlayNames.${overlay}`)}
                  />
                ))}
              </FormGroup>
              <FormGroup>
                <FormLabel>{t('wmsOverlays')}</FormLabel>
                {MONITOR_WMS_LAYER_KEYS.map((key) => (
                  <FormControlLabel
                    key={key}
                    control={
                      <Checkbox
                        checked={config.map.wmsOverlays.includes(key)}
                        onChange={(e) =>
                          update((c) => ({
                            ...c,
                            map: {
                              ...c.map,
                              wmsOverlays: toggle(c.map.wmsOverlays, key, e.target.checked),
                            },
                          }))
                        }
                      />
                    }
                    label={overlayLayers[key]?.name ?? key}
                  />
                ))}
              </FormGroup>
              <TextField
                select
                label={t('zoom')}
                value={config.map.zoom}
                onChange={(e) =>
                  update((c) => ({
                    ...c,
                    map: { ...c.map, zoom: Number(e.target.value) },
                  }))
                }
              >
                {ZOOM_LEVELS.map((zoom) => (
                  <MenuItem key={zoom} value={zoom}>
                    {zoom}
                  </MenuItem>
                ))}
              </TextField>
              <FormControlLabel
                control={
                  <Switch
                    checked={config.map.fitItems}
                    onChange={(e) =>
                      update((c) => ({
                        ...c,
                        map: { ...c.map, fitItems: e.target.checked },
                      }))
                    }
                  />
                }
                label={t('fitItems')}
              />
            </>
          ) : (
            <>
              <Typography variant="subtitle1">{t('detailsSection')}</Typography>
              <FormGroup>
                <FormLabel>{t('sections')}</FormLabel>
                {sectionOrder.map((section) => {
                  const index = config.details.sections.indexOf(section);
                  const checked = index >= 0;
                  return (
                    <Stack
                      key={section}
                      direction="row"
                      sx={{ alignItems: 'center' }}
                    >
                      <FormControlLabel
                        sx={{ flex: 1 }}
                        control={
                          <Checkbox
                            checked={checked}
                            onChange={(e) =>
                              update((c) => ({
                                ...c,
                                details: {
                                  ...c.details,
                                  sections: toggle(
                                    c.details.sections,
                                    section,
                                    e.target.checked,
                                  ),
                                },
                              }))
                            }
                          />
                        }
                        label={t(`sectionNames.${section}`)}
                      />
                      <IconButton
                        aria-label={t('moveUp')}
                        disabled={!checked || index === 0}
                        onClick={() => moveSection(section, -1)}
                      >
                        <ArrowUpwardIcon fontSize="small" />
                      </IconButton>
                      <IconButton
                        aria-label={t('moveDown')}
                        disabled={
                          !checked || index === config.details.sections.length - 1
                        }
                        onClick={() => moveSection(section, 1)}
                      >
                        <ArrowDownwardIcon fontSize="small" />
                      </IconButton>
                    </Stack>
                  );
                })}
              </FormGroup>
              {config.details.sections.includes('crew') && (
                <FormControlLabel
                  control={
                    <Switch
                      checked={config.details.hideCrewFunktionen}
                      onChange={(e) =>
                        update((c) => ({
                          ...c,
                          details: { ...c.details, hideCrewFunktionen: e.target.checked },
                        }))
                      }
                    />
                  }
                  label={t('hideCrewFunktionen')}
                />
              )}
            </>
          )}

          <Divider />
          <Typography variant="subtitle1">{t('displaySection')}</Typography>
          <Stack direction="row" spacing={2}>
            <TextField
              select
              fullWidth
              label={t('theme')}
              value={config.display.theme}
              onChange={(e) =>
                update((c) => ({
                  ...c,
                  display: {
                    ...c.display,
                    theme: e.target.value as MonitorConfig['display']['theme'],
                  },
                }))
              }
            >
              {MONITOR_THEMES.map((theme) => (
                <MenuItem key={theme} value={theme}>
                  {t(`themes.${theme}`)}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              fullWidth
              label={t('fontScale')}
              value={config.display.fontScale}
              onChange={(e) =>
                update((c) => ({
                  ...c,
                  display: { ...c.display, fontScale: Number(e.target.value) },
                }))
              }
            >
              {FONT_SCALES.map((scale) => (
                <MenuItem key={scale} value={scale}>
                  {Math.round(scale * 100)} %
                </MenuItem>
              ))}
            </TextField>
          </Stack>
          <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
            <TextField
              select
              fullWidth
              label={t('language')}
              value={config.display.language}
              onChange={(e) =>
                update((c) => ({
                  ...c,
                  display: {
                    ...c.display,
                    language: e.target.value as MonitorConfig['display']['language'],
                  },
                }))
              }
            >
              {MONITOR_LANGUAGES.map((language) => (
                <MenuItem key={language} value={language}>
                  {language === 'auto' ? t('languageAuto') : LOCALE_LABELS[language]}
                </MenuItem>
              ))}
            </TextField>
            <FormControlLabel
              sx={{ flexShrink: 0 }}
              control={
                <Switch
                  checked={config.display.showHeader}
                  onChange={(e) =>
                    update((c) => ({
                      ...c,
                      display: { ...c.display, showHeader: e.target.checked },
                    }))
                  }
                />
              }
              label={t('showHeader')}
            />
          </Stack>
          <TextField
            select
            label={t('maxAgeHours')}
            helperText={t('maxAgeHelp')}
            value={config.display.maxAgeHours}
            onChange={(e) =>
              update((c) => ({
                ...c,
                display: { ...c.display, maxAgeHours: Number(e.target.value) },
              }))
            }
          >
            {MAX_AGE_CHOICES.map((hours) => (
              <MenuItem key={hours} value={hours}>
                {hours}
              </MenuItem>
            ))}
          </TextField>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('cancel')}</Button>
        <Button
          variant="contained"
          onClick={handleSave}
          disabled={busy || !name.trim()}
        >
          {t('save')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
