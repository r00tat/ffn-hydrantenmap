'use client';

import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import PauseIcon from '@mui/icons-material/Pause';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import SkipNextIcon from '@mui/icons-material/SkipNext';
import SkipPreviousIcon from '@mui/icons-material/SkipPrevious';
import Accordion from '@mui/material/Accordion';
import AccordionDetails from '@mui/material/AccordionDetails';
import AccordionSummary from '@mui/material/AccordionSummary';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import LinearProgress from '@mui/material/LinearProgress';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import Slider from '@mui/material/Slider';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useFormatter, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import type { TimelineStep } from '../../common/firecallTimeline';
import {
  type TimelineState,
  useTimelineControls,
  useTimelineState,
} from '../../hooks/timeline/TimelineContext';
import useMapEditor from '../../hooks/useMapEditor';

const STEP_MS = 1000;
const SPEEDS = [1, 2, 4];
/** Steps listed below the slider, the current one first. */
const LISTED_STEPS = 6;
const LISTED_NAMES = 3;

function useStepText() {
  const t = useTranslations('timeline');
  const tNames = useTranslations('firecallItem.markerNames');
  return ({ action, elementType, ids, names }: TimelineStep) => {
    const key = elementType as Parameters<typeof tNames>[0];
    const type = tNames.has(key) ? tNames(key) : elementType;
    const listed = names.slice(0, LISTED_NAMES).join(', ');
    const more = names.length > LISTED_NAMES ? ` +${names.length - LISTED_NAMES}` : '';
    const element = listed
      ? `${type} ${listed}${more}`
      : ids.length > 1
        ? `${ids.length} × ${type}`
        : type;
    return t(`actions.${action}`, { element });
  };
}

function TimelinePanel({ state }: { state: TimelineState }) {
  const t = useTranslations('timeline');
  const format = useFormatter();
  const stepText = useStepText();
  const { timeline, index, step, setIndex } = state;
  const last = timeline.steps.length - 1;
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const running = playing && index < last;

  useEffect(() => {
    if (!running) return;
    const timer = setTimeout(() => setIndex(index + 1), STEP_MS / speed);
    return () => clearTimeout(timer);
  }, [running, index, speed, setIndex]);

  const go = (next: number) => {
    setPlaying(false);
    setIndex(Math.min(Math.max(next, 0), last));
  };
  const time = (at: number) =>
    format.dateTime(new Date(at), { hour: '2-digit', minute: '2-digit' });
  const recent = timeline.steps
    .map((entry, i) => ({ entry, i }))
    .slice(Math.max(0, index - LISTED_STEPS + 1), index + 1)
    .reverse();

  return (
    <>
      <Typography variant="h6" component="div">
        {format.dateTime(new Date(step.at), {
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        })}
      </Typography>
      <Box sx={{ px: 1 }}>
        <Slider
          size="small"
          aria-label={t('slider')}
          min={0}
          max={Math.max(last, 1)}
          disabled={last === 0}
          value={index}
          onChange={(_event, value) => go(value as number)}
          valueLabelDisplay="auto"
          valueLabelFormat={(i) => time(timeline.steps[Math.min(i, last)].at)}
          getAriaValueText={(i) => time(timeline.steps[Math.min(i, last)].at)}
        />
      </Box>
      <Box sx={{ display: 'flex', alignItems: 'center' }}>
        <Tooltip title={t('previous')}>
          <span>
            <IconButton
              size="small"
              aria-label={t('previous')}
              disabled={index === 0}
              onClick={() => go(index - 1)}
            >
              <SkipPreviousIcon />
            </IconButton>
          </span>
        </Tooltip>
        <Tooltip title={t(running ? 'pause' : 'play')}>
          <IconButton
            color="primary"
            aria-label={t(running ? 'pause' : 'play')}
            onClick={() => {
              // From the end it starts over.
              if (!running && index === last) setIndex(0);
              setPlaying(!running);
            }}
          >
            {running ? <PauseIcon /> : <PlayArrowIcon />}
          </IconButton>
        </Tooltip>
        <Tooltip title={t('next')}>
          <span>
            <IconButton
              size="small"
              aria-label={t('next')}
              disabled={index === last}
              onClick={() => go(index + 1)}
            >
              <SkipNextIcon />
            </IconButton>
          </span>
        </Tooltip>
        <ToggleButtonGroup
          exclusive
          size="small"
          value={speed}
          onChange={(_event, value) => value && setSpeed(value)}
          aria-label={t('speed')}
          sx={{ ml: 'auto' }}
        >
          {SPEEDS.map((value) => (
            <ToggleButton key={value} value={value} sx={{ py: 0, px: 1 }}>
              {value}×
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      </Box>
      <List dense disablePadding sx={{ mt: 0.5 }}>
        {recent.map(({ entry, i }) => (
          <ListItemButton
            key={i}
            selected={i === index}
            onClick={() => go(i)}
            sx={{ px: 0.5, gap: 1, alignItems: 'baseline', borderRadius: 1 }}
          >
            <Typography variant="caption" color="text.secondary">
              {time(entry.at)}
            </Typography>
            <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
              {stepText(entry)}
            </Typography>
          </ListItemButton>
        ))}
      </List>
    </>
  );
}

/**
 * Replays the firecall while its card is open. It lives in the sidebar because
 * the map has no room left, and only there: leaving the map ends the replay, so
 * no other page edits a past state by mistake.
 */
export default function SidebarTimeline() {
  const t = useTranslations('timeline');
  const { start, stop } = useTimelineControls();
  const state = useTimelineState();
  const { historyModeActive, selectFirecallItem } = useMapEditor();
  const [loading, setLoading] = useState(false);

  useEffect(() => stop, [stop]);

  // A loaded snapshot already is the past.
  if (historyModeActive && !state) return null;

  const open = async () => {
    setLoading(true);
    selectFirecallItem(undefined);
    await start();
    setLoading(false);
  };
  const close = () => {
    setLoading(false);
    stop();
  };

  return (
    <Box sx={{ mt: 1.5 }}>
      <Accordion
        expanded={!!state || loading}
        onChange={(_event, expanded) => (expanded ? void open() : close())}
        disableGutters
      >
        <AccordionSummary
          expandIcon={<ExpandMoreIcon />}
          sx={{
            minHeight: 44,
            '& .MuiAccordionSummary-content': { my: 0.75, alignItems: 'center' },
          }}
        >
          <Typography variant="subtitle2">{t('title')}</Typography>
        </AccordionSummary>
        <AccordionDetails sx={{ p: 1, pt: 0 }}>
          {state ? <TimelinePanel state={state} /> : loading && <LinearProgress />}
        </AccordionDetails>
      </Accordion>
    </Box>
  );
}
