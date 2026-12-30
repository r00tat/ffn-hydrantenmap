'use client';

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import { useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';
import type { AiAssistantResult } from '../../hooks/aiAssistant/types';
import useAiAssistant from '../../hooks/useAiAssistant';
import { useHoseLineDraft } from '../../hooks/useHoseLineDraft';
import { useAiConsent } from '../aiConsent/AiConsentProvider';
import type { FirecallItem } from '../firebase/firestore';

/** Typed question or command to the assistant, with the answer below. */
export default function AssistantQuery({
  firecallItems,
  disabled = false,
}: {
  firecallItems: FirecallItem[];
  disabled?: boolean;
}) {
  const t = useTranslations('ai');
  const [question, setQuestion] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<AiAssistantResult | null>(null);
  const { processText } = useAiAssistant(firecallItems);
  const { ensureConsent } = useAiConsent();
  const { confirmAllDrafts, discardAllDrafts } = useHoseLineDraft();

  const askQuestion = useCallback(async () => {
    if (!question.trim() || !(await ensureConsent())) return;
    setIsLoading(true);
    setResult(null);
    try {
      const res = await processText(question);
      setResult(res);
      if (res.success) {
        setQuestion('');
      }
    } finally {
      setIsLoading(false);
    }
  }, [ensureConsent, processText, question]);

  const handleClarification = useCallback(async (option: string) => {
    setIsLoading(true);
    setResult(null);
    try {
      const res = await processText(option);
      setResult(res);
    } finally {
      setIsLoading(false);
    }
  }, [processText]);

  // Ohne Karte ist der Vorschlag hier nur Text — bestätigen muss man ihn
  // trotzdem können, sonst bliebe er unbeantwortet im Entwurf hängen.
  const applyDraft = useCallback(async () => {
    setIsLoading(true);
    try {
      const created = await confirmAllDrafts();
      setResult((prev) =>
        prev
          ? { ...prev, drafts: undefined, message: t('draftAdded', { count: created }) }
          : prev
      );
    } catch {
      // Der Entwurf bleibt bestehen, damit ein zweiter Versuch möglich ist.
      setResult((prev) =>
        prev ? { ...prev, success: false, message: t('draftFailed') } : prev
      );
    } finally {
      setIsLoading(false);
    }
  }, [confirmAllDrafts, t]);

  const dropDraft = useCallback(() => {
    discardAllDrafts();
    setResult((prev) => (prev ? { ...prev, drafts: undefined } : prev));
  }, [discardAllDrafts]);

  return (
    <>
      <Stack direction="row" spacing={2} sx={{ alignItems: 'flex-start' }}>
        <TextField
          label={t('questionLabel')}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          fullWidth
          variant="outlined"
          placeholder={t('questionPlaceholder')}
          onKeyDown={(e) => {
            if (!isLoading && !disabled && e.key === 'Enter') {
              askQuestion();
            }
          }}
        />
        <Button
          variant="contained"
          color="primary"
          onClick={askQuestion}
          disabled={disabled || isLoading || !question.trim()}
          sx={{ minWidth: 100, height: 56 }}
        >
          {isLoading ? <CircularProgress size={24} /> : t('send')}
        </Button>
      </Stack>

      {result && (
        <Box sx={{ mt: 2 }}>
          <Alert
            severity={result.success ? 'success' : result.clarification ? 'warning' : 'error'}
            variant="outlined"
          >
            {result.message}
            {result.drafts && result.drafts.length > 0 && (
              <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
                <Button
                  size="small"
                  variant="contained"
                  onClick={applyDraft}
                  disabled={isLoading}
                >
                  {result.drafts.length > 1
                    ? t('draftConfirmAll', { count: result.drafts.length })
                    : t('draftConfirm')}
                </Button>
                <Button
                  size="small"
                  variant="outlined"
                  onClick={dropDraft}
                  disabled={isLoading}
                >
                  {result.drafts.length > 1
                    ? t('draftDiscardAll')
                    : t('draftDiscard')}
                </Button>
              </Stack>
            )}
            {result.clarification?.options && result.clarification.options.length > 0 && (
              <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
                {result.clarification.options.map((option) => (
                  <Button
                    key={option}
                    size="small"
                    variant="outlined"
                    onClick={() => handleClarification(option)}
                    disabled={isLoading}
                  >
                    {option}
                  </Button>
                ))}
              </Stack>
            )}
          </Alert>
        </Box>
      )}
    </>
  );
}
