'use client';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormGroup from '@mui/material/FormGroup';
import LinearProgress from '@mui/material/LinearProgress';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  offlineSelection,
  type OfflineRegion,
} from '../../common/terrain/offlineRegions';
import { terrainClient } from '../../common/terrain/terrainClient';
import type { TerrainStateId } from '../../common/terrain/terrainStates';

/**
 * Das Höhenmodell für den Einsatz ohne Netz vorladen.
 *
 * Nur die **Übersichtsstufe**, und je Bundesland wählbar: Burgenland allein
 * sind rund 60 MB, mit den Nachbarländern wären es mehrere hundert. Die
 * Detailstufe hat Gigabytes und wird bei Bedarf blockweise geholt.
 *
 * Bewusst eine Schaltfläche und **nicht** im Precache des Service Workers:
 * diese Menge bei jeder Installation wäre niemandem zumutbar, der die
 * Höhenlinien nie einschaltet.
 */

/** What is ticked at first: the area the fire department works in. */
const DEFAULT_REGIONS: TerrainStateId[] = ['burgenland'];

/**
 * Size of an overview block, only for an index without regions.
 *
 * Measured: 73 blocks of Burgenland are 42 MB.
 */
const FALLBACK_BLOCK_BYTES = 580_000;
const FALLBACK_BLOCKS = 73;

/** Blöcke je Anfrage. Klein genug für sichtbaren Fortschritt. */
const CHUNK = 25;

type Phase = 'idle' | 'listing' | 'loading' | 'done' | 'failed';

export default function HoehenmodellOffline() {
  const t = useTranslations('hoehenlinien');
  const [phase, setPhase] = useState<Phase>('idle');
  const [total, setTotal] = useState(0);
  const [loaded, setLoaded] = useState(0);
  const [failed, setFailed] = useState(0);
  const [regions, setRegions] = useState<OfflineRegion[]>([]);
  const [chosen, setChosen] = useState<TerrainStateId[]>(DEFAULT_REGIONS);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const list = await terrainClient().regions();
        if (active) setRegions(list);
      } catch (err) {
        // Without the list the button still loads the whole level.
        console.warn('Regionen des Höhenmodells nicht lesbar', err);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const selection = useMemo(
    () => offlineSelection(regions, chosen),
    [regions, chosen]
  );
  const megabytes = (bytes: number) => Math.max(1, Math.round(bytes / 1e6));

  const start = useCallback(async () => {
    setPhase('listing');
    setLoaded(0);
    setFailed(0);
    try {
      const client = terrainClient();
      // Asked again: the list may have failed on opening the page, and without
      // it everything would be loaded, not only the ticked states.
      const current =
        regions.length > 0 ? regions : await client.regions();
      setRegions(current);
      const blockIds =
        current.length > 0
          ? offlineSelection(current, chosen).blockIds
          : await client.blocks('overview');
      setTotal(blockIds.length);
      if (blockIds.length === 0) {
        setPhase('done');
        return;
      }

      setPhase('loading');
      // In Stücken, damit der Fortschritt sichtbar wird und nicht eine einzige
      // Anfrage minutenlang stillsteht.
      for (let at = 0; at < blockIds.length; at += CHUNK) {
        const result = await client.prefetch(
          'overview',
          blockIds.slice(at, at + CHUNK)
        );
        setLoaded((value) => value + result.loaded);
        setFailed((value) => value + result.failed);
      }
      setPhase('done');
    } catch (err) {
      console.error('Höhenmodell konnte nicht vorgeladen werden', err);
      setPhase('failed');
    }
  }, [regions, chosen]);

  const busy = phase === 'listing' || phase === 'loading';

  return (
    <Box>
      <Typography variant="subtitle2">{t('offlineTitle')}</Typography>
      <Typography variant="body2" color="text.secondary">
        {t('offlineDescription', {
          size: megabytes(
            regions.length > 0
              ? selection.bytes
              : FALLBACK_BLOCKS * FALLBACK_BLOCK_BYTES
          ),
        })}
      </Typography>

      {regions.length > 0 && (
        <FormGroup row>
          {regions.map((region) => (
            <FormControlLabel
              key={region.id}
              control={
                <Checkbox
                  size="small"
                  checked={chosen.includes(region.id)}
                  disabled={busy}
                  onChange={(event) =>
                    setChosen((ids) =>
                      event.target.checked
                        ? [...ids, region.id]
                        : ids.filter((id) => id !== region.id)
                    )
                  }
                />
              }
              label={t('offlineRegion', {
                name: t(`state.${region.id}`),
                size: megabytes(region.bytes),
              })}
            />
          ))}
        </FormGroup>
      )}

      <Button
        variant="outlined"
        size="small"
        sx={{ mt: 1 }}
        disabled={busy || (regions.length > 0 && chosen.length === 0)}
        onClick={() => void start()}
      >
        {t('offlineStart')}
      </Button>

      {busy && (
        <Box sx={{ mt: 1 }}>
          <Typography variant="caption" color="text.secondary">
            {t('offlineProgress', { loaded: loaded + failed, total })}
          </Typography>
          <LinearProgress
            variant={total > 0 ? 'determinate' : 'indeterminate'}
            value={total > 0 ? ((loaded + failed) / total) * 100 : undefined}
          />
        </Box>
      )}

      {phase === 'done' && total === 0 && (
        <Typography variant="caption" sx={{ display: 'block', mt: 1 }}>
          {t('offlineUnavailable')}
        </Typography>
      )}
      {phase === 'done' && total > 0 && (
        <Typography variant="caption" sx={{ display: 'block', mt: 1 }}>
          {t('offlineDone', { loaded, failed })}
        </Typography>
      )}
      {phase === 'failed' && (
        <Typography
          variant="caption"
          color="error"
          sx={{ display: 'block', mt: 1 }}
        >
          {t('offlineFailed')}
        </Typography>
      )}
    </Box>
  );
}
