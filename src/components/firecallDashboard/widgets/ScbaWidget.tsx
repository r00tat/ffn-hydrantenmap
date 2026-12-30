'use client';

import AddIcon from '@mui/icons-material/Add';
import AirIcon from '@mui/icons-material/Air';
import FlagIcon from '@mui/icons-material/Flag';
import PauseIcon from '@mui/icons-material/Pause';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import StopIcon from '@mui/icons-material/Stop';
import UTurnLeftIcon from '@mui/icons-material/UTurnLeft';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { truppLabel, type AtemschutzTrupp, type Geraetesatz } from '../../../common/atemschutz';
import {
  berechneStand,
  dringlichkeit,
  sortierteAbfragen,
  type Dringlichkeit,
  type UeberwachungStand,
} from '../../../common/atemschutzUeberwachung';
import useAtemschutzEinsatzdaten from '../../../hooks/useAtemschutzEinsatzdaten';
import { useFirecallFeature } from '../../../hooks/useFeature';
import useFirebaseLogin from '../../../hooks/useFirebaseLogin';
import useTicker from '../../../hooks/useTicker';
import UeberwachungCard from '../../Atemschutz/UeberwachungCard';
import {
  istEinheitName,
  leseEinheit,
  truppsToWatch,
} from '../../Atemschutz/einheiten';
import useReplanWarningsOnReconnect from '../../Atemschutz/useReplanWarningsOnReconnect';
import useTruppDialogs, { type TruppCardHandlers } from '../../Atemschutz/useTruppDialogs';
import useUeberwachungHinweise from '../../Atemschutz/useUeberwachungHinweise';
import OfflineListHint from '../../site/OfflineListHint';
import { useDashboard, type WidgetProps } from '../dashboardContext';
import { ActionIcon, Metric, useTimeOfDay, WidgetActions, WidgetEmpty, WidgetMore } from '../widgetUi';

const ROWS_M = 4;
const NO_TEAMS: AtemschutzTrupp[] = [];
const COLOR: Record<Dringlichkeit, string> = {
  ok: 'success.main',
  achtung: 'warning.main',
  kritisch: 'error.main',
  ueberschritten: 'error.main',
};

interface Row {
  trupp: AtemschutzTrupp;
  stand?: UeberwachungStand;
}

/** Deployed teams first, the shortest time to the retreat on top. */
function toRows(
  imEinsatz: AtemschutzTrupp[],
  others: AtemschutzTrupp[],
  jetzt: Date,
  vorgabe: Geraetesatz,
): Row[] {
  const deployed = imEinsatz
    .map((trupp) => ({ trupp, stand: berechneStand(trupp, jetzt, { vorgabe }) }))
    .sort(
      (a, b) =>
        (a.stand?.minutenBisRueckzug ?? Infinity) - (b.stand?.minutenBisRueckzug ?? Infinity),
    );
  return [...deployed, ...others.map((trupp) => ({ trupp }))];
}

function TeamState({ stand }: { stand?: UeberwachungStand }) {
  const t = useTranslations('atemschutz.ueberwachung');
  const time = useTimeOfDay();
  if (!stand) return null;
  const minutes = Math.floor(stand.minutenBisRueckzug);
  const parts = [t('bar', { druck: Math.round(stand.vermuteterDruck) })];
  if (stand.pausiertSeit) parts.push(t('pausiertSeit', { zeit: time(stand.pausiertSeit) }));
  else if (stand.rueckzugSeit) parts.push(`${t('rueckzugSeit')} ${time(stand.rueckzugSeit)}`);
  else {
    parts.push(
      `${t('rueckzugUm')} ${time(stand.rueckzugZeit)} (${
        minutes >= 0
          ? t('inMinuten', { minuten: minutes })
          : t('ueberfaelligSeit', { minuten: Math.abs(minutes) })
      })`,
    );
  }
  return (
    <Typography
      variant="body2"
      component="div"
      sx={{ fontWeight: 600, color: COLOR[dringlichkeit(stand)] }}
    >
      {parts.join(' · ')}
    </Typography>
  );
}

/** The next steps of a team, under the same conditions as on its card. */
function TeamActions({ trupp, stand, on }: Row & { on: TruppCardHandlers }) {
  const t = useTranslations('atemschutz.ueberwachung.actions');
  if (trupp.status === 'imEinsatz') {
    const checks = sortierteAbfragen(trupp);
    const retreating = checks.some((a) => a.rueckzug);
    const arrived = checks.some((a) => a.amZiel);
    return (
      <>
        <Button
          size="small"
          variant="contained"
          startIcon={<AirIcon />}
          onClick={on.onDruckabfrage}
        >
          {t('druckabfrage')}
        </Button>
        {!arrived && !retreating && (
          <ActionIcon label={t('amZiel')} onClick={() => on.onEreignis?.('amZiel')}>
            <FlagIcon />
          </ActionIcon>
        )}
        {stand?.pausiertSeit ? (
          <ActionIcon label={t('fortsetzen')} onClick={() => on.onEreignis?.('pauseEnde')}>
            <PlayArrowIcon />
          </ActionIcon>
        ) : (
          <ActionIcon label={t('pause')} onClick={() => on.onEreignis?.('pauseStart')}>
            <PauseIcon />
          </ActionIcon>
        )}
        {!retreating && (
          <ActionIcon label={t('rueckzug')} onClick={() => on.onEreignis?.('rueckzug')}>
            <UTurnLeftIcon />
          </ActionIcon>
        )}
        <ActionIcon label={t('einsatzBeenden')} onClick={on.onRueckkehr}>
          <StopIcon />
        </ActionIcon>
      </>
    );
  }
  if (trupp.status === 'zurueck') {
    return (
      <>
        <Button size="small" onClick={on.onBereitZumAbmarsch}>
          {t('bereitZumAbmarsch')}
        </Button>
        <Button size="small" onClick={on.onAnSammelplatz}>
          {t('anSammelplatz')}
        </Button>
      </>
    );
  }
  return (
    <Button
      size="small"
      variant="outlined"
      startIcon={<PlayArrowIcon />}
      onClick={on.onEinsatzauftrag}
    >
      {t('einsatzauftrag')}
    </Button>
  );
}

/**
 * Breathing apparatus monitoring on the dashboard. Everything that can be
 * recorded on the monitoring page can be recorded here, through the same
 * dialogs and writes (`useTruppDialogs`).
 *
 * It warns only when this device or account is responsible for a team, with
 * exactly the teams the page would use: the scheduled native notifications are
 * replaced as a whole, a different list would cancel those of the page.
 */
export default function ScbaWidget({ size }: WidgetProps) {
  const t = useTranslations('atemschutz.ueberwachung');
  const { firecall, canWrite } = useDashboard();
  const { uid } = useFirebaseLogin();
  const jetzt = useTicker();
  const [meineEinheit] = useState(leseEinheit);
  const { trupps, truppsSettled, fromCache } = useAtemschutzEinsatzdaten(firecall.id);
  // Switched off: running teams can be finished, new ones cannot be added.
  const canAddTeam = useFirecallFeature('atemschutz') && canWrite;
  const hasOwnUnit = istEinheitName(meineEinheit);

  const { openDialog, dialogs, cardHandlers, vorgabe } = useTruppDialogs({
    firecallId: firecall.id,
    trupps: trupps.protokoll,
    jetzt,
    meineEinheit,
    zielEinheit: hasOwnUnit ? meineEinheit : undefined,
    // With teams the inventory is needed: it decides the assumed cylinders and
    // with them the remaining time, which must be the same as on the page.
    loadInventory: trupps.aktuell.length > 0,
  });

  const responsible =
    hasOwnUnit || (!!uid && trupps.imEinsatz.some((x) => x.ueberwachungUids?.includes(uid)));
  const watched = useMemo(
    () => (responsible ? truppsToWatch(trupps.imEinsatz, meineEinheit, uid) : NO_TEAMS),
    [meineEinheit, responsible, trupps.imEinsatz, uid],
  );
  useUeberwachungHinweise({
    firecallId: firecall.id,
    firecallName: firecall.name,
    trupps: watched,
    settled: responsible && truppsSettled,
    jetzt,
    vorgabe,
  });
  const activeIds = useMemo(
    () => trupps.imEinsatz.flatMap((x) => (x.id ? [x.id] : [])),
    [trupps.imEinsatz],
  );
  useReplanWarningsOnReconnect(canWrite ? firecall.id : undefined, activeIds);

  const waiting = [...trupps.bereit, ...trupps.zugeteilt];
  // Handed over to the staging area: no longer a matter of the monitoring.
  const returned = trupps.zurueck.filter((x) => !x.ueberwachungBis);
  const rows = toRows(trupps.imEinsatz, [...waiting, ...returned], jetzt, vorgabe);

  const content = () => {
    if (rows.length === 0) {
      return (
        <>
          <WidgetEmpty>{t('empty.imEinsatz')}</WidgetEmpty>
          {canAddTeam && (
            <Button
              size="small"
              startIcon={<AddIcon />}
              onClick={() => openDialog({ art: 'trupp' })}
              sx={{ mt: 0.5 }}
            >
              {t('actions.truppErfassen')}
            </Button>
          )}
        </>
      );
    }
    if (size === 'L') {
      return (
        <Stack spacing={1}>
          {rows.map(({ trupp }) => (
            <UeberwachungCard
              key={trupp.id}
              trupp={trupp}
              jetzt={jetzt}
              vorgabe={vorgabe}
              canWrite={canWrite}
              istAktuell
              {...cardHandlers(trupp)}
            />
          ))}
        </Stack>
      );
    }
    const shown = rows.slice(0, size === 'S' ? 1 : ROWS_M);
    return (
      <Stack spacing={1}>
        {size === 'S' && trupps.imEinsatz.length > 0 && (
          <Metric
            value={trupps.imEinsatz.length}
            label={`${t('sections.imEinsatz')} · ${waiting.length} ${t('sections.bereit')}`}
          />
        )}
        {shown.map((row) => (
          <Box key={row.trupp.id}>
            <Typography variant="body2" component="div" noWrap>
              <strong>{truppLabel(row.trupp)}</strong>
              {row.trupp.entsendetAn && ` · ${row.trupp.entsendetAn}`}
              {!row.stand && ` · ${t(`status.${row.trupp.status}`)}`}
            </Typography>
            <TeamState stand={row.stand} />
            {canWrite && (
              <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center' }}>
                <TeamActions {...row} on={cardHandlers(row.trupp)} />
              </Box>
            )}
          </Box>
        ))}
        {rows.length > shown.length && <MoreTeams count={rows.length - shown.length} />}
      </Stack>
    );
  };

  return (
    <>
      {canAddTeam && rows.length > 0 && (
        <WidgetActions>
          <ActionIcon
            label={t('actions.truppErfassen')}
            onClick={() => openDialog({ art: 'trupp' })}
          >
            <AddIcon />
          </ActionIcon>
        </WidgetActions>
      )}
      <OfflineListHint fromCache={fromCache} empty={rows.length === 0} />
      {content()}
      {dialogs}
    </>
  );
}

function MoreTeams({ count }: { count: number }) {
  const t = useTranslations('firecallDashboard');
  return <WidgetMore>{t('more', { count })}</WidgetMore>;
}
