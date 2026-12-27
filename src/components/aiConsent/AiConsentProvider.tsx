'use client';

import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Link from '@mui/material/Link';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import useFirebaseLogin from '../../hooks/useFirebaseLogin';
import { hasAiConsent, setAiConsent, subscribeAiConsent } from './aiConsentStore';

interface AiConsent {
  granted: boolean;
  /**
   * Call before anything is recorded or sent to Gemini. Asks the user if they
   * have not agreed yet; `false` means nothing may be sent.
   */
  ensureConsent: () => Promise<boolean>;
  revoke: () => void;
}

// Without a provider nobody can be asked, so nothing is sent.
const AiConsentContext = createContext<AiConsent>({
  granted: false,
  ensureConsent: async () => false,
  revoke: () => undefined,
});

export const useAiConsent = () => useContext(AiConsentContext);

export default function AiConsentProvider({ children }: { children: ReactNode }) {
  const t = useTranslations('aiConsent');
  const { uid } = useFirebaseLogin();
  const [open, setOpen] = useState(false);
  const waiting = useRef<((granted: boolean) => void)[]>([]);
  const granted = useSyncExternalStore(
    subscribeAiConsent,
    () => hasAiConsent(uid),
    () => false,
  );

  const ensureConsent = useCallback(async () => {
    if (!uid) return false;
    if (hasAiConsent(uid)) return true;
    setOpen(true);
    return new Promise<boolean>((resolve) => {
      waiting.current.push(resolve);
    });
  }, [uid]);

  const answer = (agreed: boolean) => {
    if (agreed && uid) setAiConsent(uid, true);
    setOpen(false);
    waiting.current.splice(0).forEach((resolve) => resolve(agreed));
  };

  const revoke = useCallback(() => {
    if (uid) setAiConsent(uid, false);
  }, [uid]);

  const value = useMemo(
    () => ({ granted, ensureConsent, revoke }),
    [granted, ensureConsent, revoke],
  );

  return (
    <AiConsentContext.Provider value={value}>
      {children}
      <Dialog
        open={open}
        onClose={() => answer(false)}
        aria-labelledby="ai-consent-title"
      >
        <DialogTitle id="ai-consent-title">{t('title')}</DialogTitle>
        <DialogContent>
          <Typography>{t('recipient')}</Typography>
          <ul>
            <li>{t('dataInput')}</li>
            <li>{t('dataFirecall')}</li>
            <li>{t('dataPosition')}</li>
          </ul>
          <Typography sx={{ mb: 1 }}>{t('voluntary')}</Typography>
          <Link href="/datenschutz" target="_blank" rel="noopener">
            {t('privacyLink')}
          </Link>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => answer(false)}>{t('decline')}</Button>
          <Button onClick={() => answer(true)}>{t('accept')}</Button>
        </DialogActions>
      </Dialog>
    </AiConsentContext.Provider>
  );
}
