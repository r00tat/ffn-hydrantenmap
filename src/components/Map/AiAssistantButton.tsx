'use client';

import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import CheckIcon from '@mui/icons-material/Check';
import StopIcon from '@mui/icons-material/Stop';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import Fab from '@mui/material/Fab';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { SxProps, Theme } from '@mui/material/styles';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import useAudioRecorder from '../../hooks/useAudioRecorder';
import useAiAssistant from '../../hooks/useAiAssistant';
import { useFirecallFeature } from '../../hooks/useFeature';
import useAiLiveAssistant from '../../hooks/aiAssistant/useAiLiveAssistant';
import { useHoseLineDraft } from '../../hooks/useHoseLineDraft';
import { FirecallItem } from '../firebase/firestore';
import type { AiAssistantResult } from '../../hooks/aiAssistant/types';
import { useAiConsent } from '../aiConsent/AiConsentProvider';
import AiActionToast, { AiToastState } from './AiActionToast';
import AiMemoryNotes from './AiMemoryNotes';
import { useOnlineOnly } from '../site/OnlineOnly';
import { useFirecallId } from '../../hooks/useFirecall';
import { speakMessage } from '../../common/speech';
import { LatencyRun, startLatencyRun } from '../../hooks/aiAssistant/latency';
import { createLiveAvailability } from '../../hooks/aiAssistant/liveAvailability';
import { useDebugLogging } from '../../hooks/useDebugging';
import { reportLiveFailure } from '../../app/actions/aiLiveToken';
import { assistantStartRequests, usePendingRequest } from '../hotkeys/pendingRequest';

/** Abstand zwischen Laden der Karte und Start über einen Shortcut. */
const LAUNCH_START_DELAY_MS = 1000;

interface AiAssistantButtonProps {
  firecallItems: FirecallItem[];
  containerSx?: SxProps<Theme>;
}

const MAX_RECORDING_TIME_MS = 30000;

// Audio feedback using Web Audio API
function playBeep(frequency: number, duration: number, type: OscillatorType = 'sine') {
  try {
    const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();

    oscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);

    oscillator.frequency.value = frequency;
    oscillator.type = type;
    gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + duration);

    oscillator.start(audioContext.currentTime);
    oscillator.stop(audioContext.currentTime + duration);
  } catch (e) {
    // Audio not supported, fail silently
  }
}

function playStartBeep() {
  playBeep(880, 0.15); // High A note - short beep for start
}

function playStopBeep() {
  playBeep(440, 0.1); // Lower A note
  setTimeout(() => playBeep(660, 0.15), 100); // Then higher - two-tone for stop
}

/** Shown only when the firecall's group has the AI module switched on. */
export default function AiAssistantButton(props: AiAssistantButtonProps) {
  return useFirecallFeature('ki') ? <EnabledAiAssistantButton {...props} /> : null;
}

function EnabledAiAssistantButton({ firecallItems, containerSx }: AiAssistantButtonProps) {
  const t = useTranslations('ai');
  const firecallId = useFirecallId();
  const { state: recorderState, startRecording, stopRecording, error: recorderError } = useAudioRecorder();
  const { processAudio, processText, undoLastAction, processingStatus } = useAiAssistant(firecallItems);
  const { confirmAllDrafts, discardAllDrafts } = useHoseLineDraft();
  const { offline, hint: offlineHint } = useOnlineOnly();
  const { warn: logWarn } = useDebugLogging();
  const { ensureConsent } = useAiConsent();

  const [toast, setToast] = useState<AiToastState>({
    open: false,
    message: '',
    severity: 'success',
  });
  const [isAiProcessing, setIsAiProcessing] = useState(false);

  const maxRecordingTimerRef = useRef<NodeJS.Timeout | null>(null);
  /**
   * Ob der nächste Tipp Live versucht. Was sich nicht bessert (kein Live-Key,
   * Kontingent aufgebraucht), bleibt beim Einzelaufruf; ein Netz- oder
   * Verbindungsfehler nur für eine Minute. Vorher genügte ein einziger
   * Fehlschlag, und das Gerät blieb bis zum Neuladen ohne Live — siehe
   * `liveAvailability.ts`.
   */
  const [liveAvailability] = useState(() => createLiveAvailability());

  const showResult = useCallback(async (result: AiAssistantResult, run?: LatencyRun) => {
    setToast({
      open: true,
      message: result.message,
      severity: result.success ? 'success' : result.clarification ? 'warning' : 'error',
      showUndo: result.success && !!result.createdItemId,
      clarificationOptions: result.clarification?.options,
      draftCount: result.drafts?.length ?? 0,
    });
    run?.mark('antwort angezeigt');
    // Speak answers from the AI — im Gespräch hat das Modell den Satz bereits
    // selbst gesprochen.
    if (result.isAnswer && result.message && !result.spokenByModel) {
      // Bis zur Sprachausgabe wartet der Benutzer weiter — deshalb gehört
      // auch dieser Schritt in die Messung (Issue #740).
      await (run
        ? run.phase('sprachausgabe', () => speakMessage(result.message), {
            zeichen: result.message.length,
          })
        : speakMessage(result.message));
    }
    run?.finish();
  }, []);

  /**
   * Die laufende Antwort erscheint, während sie gesprochen wird. Vorher stand
   * die Meldung erst am Ende des Beitrags — also dann, wenn der Satz längst
   * gesprochen war.
   *
   * Nur `message` wird angefasst: „Rückgängig", Rückfragen und Entwürfe hängen
   * am fertigen Ergebnis und kämen hier zu früh.
   */
  const handlePartialAnswer = useCallback((text: string) => {
    setToast((prev) => ({ ...prev, open: true, message: text, severity: 'success' }));
  }, []);

  const live = useAiLiveAssistant(firecallItems, {
    onPartialAnswer: handlePartialAnswer,
    onTurn: (result) => {
      void showResult(result);
    },
  });

  // Show recorder errors - reacting to external state change from hook
  useEffect(() => {
    if (recorderError) {
      setToast({
        open: true,
        message: recorderError,
        severity: 'error',
      });
      speakMessage(recorderError);
    }
  }, [recorderError]);

  /** Aufnahme beenden und den Einzelaufruf anstoßen (Rückfallweg). */
  const stopAndProcess = useCallback(async (label: string) => {
    if (maxRecordingTimerRef.current) {
      clearTimeout(maxRecordingTimerRef.current);
      maxRecordingTimerRef.current = null;
    }

    // Der Lauf beginnt hier, weil ab hier gewartet wird — alles davor ist
    // Aufnahmezeit und zählt nicht zur Latenz (Issue #740).
    const run = startLatencyRun(label);
    playStopBeep();

    const audio = await run.phase('aufnahme abschließen', () => stopRecording());
    if (!audio) {
      run.finish();
      return;
    }

    setIsAiProcessing(true);
    try {
      await showResult(await processAudio(audio, run), run);
    } finally {
      setIsAiProcessing(false);
    }
  }, [processAudio, showResult, stopRecording]);

  /**
   * Ein Tippen startet das Gespräch, das nächste beendet es. Steht die
   * Live-Sitzung nicht zur Verfügung, bleibt es beim Aufnehmen und Absenden
   * eines einzelnen Befehls.
   */
  const toggleAssistant = useCallback(async () => {
    if (live.isActive) {
      playStopBeep();
      await live.endConversation();
      return;
    }

    if (recorderState === 'recording') {
      await stopAndProcess('sprachbefehl');
      return;
    }

    if (!(await ensureConsent())) return;

    playStartBeep();

    if (live.isSupported && liveAvailability.canTry()) {
      try {
        await live.startConversation();
        liveAvailability.recordSuccess();
        return;
      } catch (error) {
        // Der Benutzer will sprechen — deshalb geht es sofort im Einzelaufruf
        // weiter. Der Hinweis sagt nur, *dass* umgeschaltet wurde: Ohne ihn
        // sah es aus, als sei Live für diesen Benutzer gesperrt.
        // Über `warn` des Debug-Loggings, nicht `console.warn`: Nur so steht der
        // Grund auch ohne eingeschaltetes Debug-Logging im Bug-Report. Und
        // zusätzlich im Serverlog, denn gescheitert wird im Browser — dort, wo
        // niemand nachsieht (siehe `reportLiveFailure`).
        const kind = liveAvailability.recordFailure(error);
        const detail = error instanceof Error ? error.message : String(error);
        void logWarn('[AI] Live-Gespräch nicht verfügbar, weiter im Einzelaufruf', {
          error: detail,
          kind,
        });
        void reportLiveFailure(`${kind}: ${detail}`).catch(() => undefined);
        await live.endConversation();
        setToast({
          open: true,
          message: t(kind === 'permanent' ? 'liveUnavailablePermanent' : 'liveUnavailableRetry'),
          severity: 'info',
        });
      }
    }

    await startRecording();
    // Auto-stop after max recording time
    maxRecordingTimerRef.current = setTimeout(() => {
      void stopAndProcess('sprachbefehl (zeitlimit)');
    }, MAX_RECORDING_TIME_MS);
  }, [ensureConsent, live, liveAvailability, logWarn, recorderState, startRecording, stopAndProcess, t]);

  const handleClick = useCallback(async (event: React.MouseEvent) => {
    event.stopPropagation();
    event.preventDefault();
    await toggleAssistant();
  }, [toggleAssistant]);

  /**
   * App-Shortcut bzw. Widget „Sprach-Assistent" (`?start=assistant`). Erst
   * wenn der Einsatz feststeht, und mit kurzem Abstand: Der Kartenkontext geht
   * zu Beginn des Gesprächs hinaus (docs/ai-sprachassistent.md), die
   * Elemente sollen dann schon geladen sein. Offline fällt der Start weg,
   * statt später unvermittelt loszulegen.
   */
  usePendingRequest(
    assistantStartRequests,
    () => {
      if (offline) {
        setToast({ open: true, message: offlineHint, severity: 'info' });
        return;
      }
      window.setTimeout(() => {
        void toggleAssistant();
      }, LAUNCH_START_DELAY_MS);
    },
    firecallId !== 'unknown',
  );

  /**
   * „Fertig" — schließt den gesprochenen Beitrag sofort. Ohne das wartet der
   * Server die Sprechpause ab, was nach einem zögernden Satzende spürbar
   * dauert.
   */
  const handleFinishSpeaking = useCallback(async (event: React.MouseEvent) => {
    event.stopPropagation();
    event.preventDefault();
    await live.finishSpeaking();
  }, [live]);

  const handleToastClose = useCallback(() => {
    setToast((prev) => ({ ...prev, open: false }));
  }, []);

  const handleUndo = useCallback(async () => {
    // Welcher Weg das Element angelegt hat, weiß nur der jeweilige Hook — der
    // andere meldet dann schlicht, dass er nichts zurückzunehmen hat.
    const success = (await live.undoLastAction()) || (await undoLastAction());
    if (success) {
      setToast({
        open: true,
        message: 'Rückgängig gemacht',
        severity: 'success',
      });
    }
  }, [live, undoLastAction]);

  const handleClarificationSelect = useCallback(async (option: string) => {
    const run = startLatencyRun('rückfrage beantwortet');
    setIsAiProcessing(true);
    try {
      await showResult(await processText(option, run), run);
    } finally {
      setIsAiProcessing(false);
    }
  }, [processText, showResult]);

  const handleDraftConfirm = useCallback(async () => {
    try {
      const created = await confirmAllDrafts();
      if (created > 0) {
        setToast({
          open: true,
          message: t('draftAdded', { count: created }),
          severity: 'success',
        });
      }
    } catch {
      // Was schon angelegt wurde, bleibt; der Rest steht weiter als Entwurf.
      setToast({ open: true, message: t('draftFailed'), severity: 'error' });
    }
  }, [confirmAllDrafts, t]);

  const handleDraftDiscard = useCallback(() => {
    discardAllDrafts();
  }, [discardAllDrafts]);

  const isRecording = recorderState === 'recording';
  const isProcessing = recorderState === 'processing' || isAiProcessing;

  const statusLabels: Record<string, string> = {
    listening: 'Gespräch läuft...',
    executing: 'Führe aus...',
    speaking: 'Antwortet...',
    analyzing: 'Analysiere...',
  };
  // Beide Wege melden denselben Fortschritt, aktiv ist immer nur einer.
  const activeStatus = live.status !== 'idle' ? live.status : processingStatus;
  const statusText = isRecording
    ? 'Aufnahme...'
    : activeStatus !== 'idle'
      ? statusLabels[activeStatus]
      : isProcessing
        ? 'Verarbeitung...'
        : null;

  const isOpen = live.isActive || isRecording;
  // Der Assistent braucht den Server (Gemini). Offline erkennbar deaktiviert —
  // ein laufendes Gespräch bzw. eine Aufnahme bleibt aber beendbar.
  const aiOffline = offline && !isOpen;

  return (
    <>
      <Box
        sx={[
          {
            position: 'absolute',
            bottom: 172,
            right: 16,
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 1,
            zIndex: 1000,
          },
          ...(Array.isArray(containerSx) ? containerSx : containerSx ? [containerSx] : []),
        ]}
      >
        {statusText && (
          <Typography
            variant="body2"
            sx={{
              backgroundColor: isOpen ? 'error.main' : 'primary.main',
              color: 'white',
              px: 1.5,
              py: 0.5,
              borderRadius: 2,
              whiteSpace: 'nowrap',
              fontWeight: 'medium',
              fontSize: '0.875rem',
              boxShadow: 2,
            }}
          >
            {statusText}
          </Typography>
        )}
        <AiMemoryNotes firecallId={firecallId} />
        {live.isActive && (
          <Tooltip title="Fertig — jetzt antworten">
            <span>
              <Fab
                color="primary"
                aria-label="Beitrag beenden"
                size="small"
                onClick={handleFinishSpeaking}
              >
                <CheckIcon />
              </Fab>
            </span>
          </Tooltip>
        )}
        <Tooltip
          title={
            aiOffline
              ? offlineHint
              : live.isActive
              ? 'Gespräch beenden'
              : isRecording
                ? 'Klicken zum Stoppen'
                : 'KI-Assistent (klicken zum Sprechen)'
          }
        >
          <span>
            <Fab
              color={isOpen ? 'error' : 'default'}
              aria-label="AI assistant"
              size="small"
              onClick={handleClick}
              disabled={isProcessing || aiOffline}
              sx={{
                animation: isOpen ? 'pulse 1s infinite' : 'none',
                '@keyframes pulse': {
                  '0%': { boxShadow: '0 0 0 0 rgba(244, 67, 54, 0.4)' },
                  '70%': { boxShadow: '0 0 0 10px rgba(244, 67, 54, 0)' },
                  '100%': { boxShadow: '0 0 0 0 rgba(244, 67, 54, 0)' },
                },
              }}
            >
              {isProcessing ? (
                <CircularProgress size={24} color="inherit" />
              ) : live.isActive ? (
                <StopIcon />
              ) : (
                <AutoAwesomeIcon />
              )}
            </Fab>
          </span>
        </Tooltip>
      </Box>
      <AiActionToast
        state={toast}
        onClose={handleToastClose}
        onUndo={handleUndo}
        onClarificationSelect={handleClarificationSelect}
        onDraftConfirm={handleDraftConfirm}
        onDraftDiscard={handleDraftDiscard}
      />
    </>
  );
}
