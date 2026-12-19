import HistoryIcon from '@mui/icons-material/History';
import LockIcon from '@mui/icons-material/Lock';
import VisibilityIcon from '@mui/icons-material/Visibility';
import LocalFireDepartmentTwoToneIcon from '@mui/icons-material/LocalFireDepartmentTwoTone';
import MenuIcon from '@mui/icons-material/Menu';
import AppBar from '@mui/material/AppBar';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Toolbar from '@mui/material/Toolbar';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import Image from 'next/image';
import FirecallLink from './FirecallLink';
import React, { useCallback, useState } from 'react';
import useFirebaseLogin from '../../hooks/useFirebaseLogin';
import useFirecall from '../../hooks/useFirecall';
import {
  useIsFirecallReadOnly,
  useIsReadOnlyFirecallGuest,
} from '../../hooks/useFirecallWriteAccess';
import useMapEditor from '../../hooks/useMapEditor';
import { FirecallHistory } from '../firebase/firestore';
import EinsatzDialog from '../FirecallItems/EinsatzDialog';
import { BRAND_ACCENT } from '../providers/theme';
import HistoryDialog from './HistoryDialog';
import NetworkStatusChip from './NetworkStatusChip';

function HeaderBar({
  isDrawerOpen,
  setIsDrawerOpen,
}: {
  isDrawerOpen: boolean;
  setIsDrawerOpen: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  const t = useTranslations('header');
  const tShare = useTranslations('firecallShare');
  const { isSignedIn, displayName, photoURL, isAuthorized } = useFirebaseLogin();
  const firecall = useFirecall();
  const { history, selectHistory, selectedHistory, historyModeActive } = useMapEditor();
  const isReadOnlyGuest = useIsReadOnlyFirecallGuest();
  const isFirecallReadOnly = useIsFirecallReadOnly();
  const tArchiv = useTranslations('archiv');
  const [isHistoryDialogOpen, setIsHistoryDialogOpen] = useState(false);
  const historyDialogClose = useCallback(
    (history?: FirecallHistory) => {
      setIsHistoryDialogOpen(false);
      selectHistory(history?.id);
    },
    [selectHistory],
  );
  const [einsatzDialog, setEinsatzDialog] = useState(false);

  return (
    <>
      <Box sx={{ flexShrink: 0 }}>
        <AppBar position="static" sx={{ borderBottom: `3px solid ${BRAND_ACCENT}` }}>
          <Toolbar>
            {isSignedIn && (
              <IconButton
                size="large"
                edge="start"
                color="inherit"
                aria-label={t('menuAria')}
                sx={{ mr: 2 }}
                onClick={() => setIsDrawerOpen(!isDrawerOpen)}
              >
                <MenuIcon />
              </IconButton>
            )}
            {/* Logo und App-Titel führen zurück zur Karte, der Einsatzname
                daneben zur Detailseite. Das Logo ist auch auf dem Handy
                sichtbar, wo der Titel fehlt; deshalb trägt der Link ein
                eigenes Label. */}
            <Tooltip title={t('mapLink')}>
              <FirecallLink
                href={firecall?.id ? `/einsatz/${firecall.id}` : '/'}
                aria-label={t('mapLink')}
                style={{
                  color: 'inherit',
                  textDecoration: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  flexShrink: 0,
                  paddingRight: 4,
                }}
              >
                <Image
                  src="/brand/logo-weiss.png"
                  alt=""
                  width={36}
                  height={36}
                  priority
                  style={{ flexShrink: 0, marginRight: 8 }}
                />
                <Typography
                  variant="h6"
                  component="span"
                  noWrap
                  sx={(theme) => ({
                    display: 'none',
                    [theme.breakpoints.up('sm')]: {
                      display: 'inline',
                    },
                  })}
                >
                  {t('appTitle')}
                </Typography>
              </FirecallLink>
            </Tooltip>
            <Box
              sx={{
                flexGrow: 1,
                display: 'flex',
                alignItems: 'baseline',
                minWidth: 0,
              }}
            >
              <Typography
                variant="h6"
                component="div"
                noWrap
                sx={{
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {firecall?.id ? (
                  <Tooltip title={t('firecallDetailsTooltip')} describeChild>
                    <FirecallLink
                      href={`/einsatz/${firecall.id}/details`}
                      style={{ color: 'inherit', textDecoration: 'none' }}
                    >
                      {firecall.name || ''}
                    </FirecallLink>
                  </Tooltip>
                ) : (
                  firecall?.name || ''
                )}
                {!isSignedIn && t('loginRequired')}
                {isSignedIn && !isAuthorized && t('authorizationRequired')}
              </Typography>

              {selectedHistory && (
                <Typography
                  noWrap
                  sx={{
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    pl: 2,
                  }}
                >
                  {selectedHistory?.description}
                </Typography>
              )}
            </Box>

            {/* Verbindungsstatus: offline bzw. „wird übertragen", online
                unsichtbar. Auch vor dem Login sichtbar. */}
            <NetworkStatusChip />

            {/* Erklärt dem Einsatz-Gast, warum keine Bedienelemente zum
                Bearbeiten sichtbar sind. */}
            {isReadOnlyGuest && (
              <Tooltip title={tShare('readOnlyGuestHint')}>
                <Chip
                  icon={<VisibilityIcon />}
                  label={tShare('accessRead')}
                  size="small"
                  sx={{
                    backgroundColor: '#fff',
                    ml: 1,
                    mr: 1,
                    flexShrink: 0,
                  }}
                />
              </Tooltip>
            )}

            {/* Einsatz auf „nur lesen" — erklärt, warum nichts bearbeitbar
                ist (docs/einsatz-archiv.md). */}
            {isFirecallReadOnly && !isReadOnlyGuest && (
              <Tooltip title={tArchiv('readOnlyHint')}>
                <Chip
                  icon={<LockIcon />}
                  label={tArchiv('readOnlyChip')}
                  size="small"
                  className="t-firecall-readonly-chip"
                  sx={{
                    backgroundColor: '#fff',
                    ml: 1,
                    mr: 1,
                    flexShrink: 0,
                  }}
                />
              </Tooltip>
            )}

            {isSignedIn && !isReadOnlyGuest && (
              <Tooltip title={t('newFirecallTooltip')}>
                <Button
                  color={'info'}
                  style={{
                    backgroundColor: '#fff',
                    marginLeft: 8,
                    marginRight: 8,
                  }}
                  onClick={() => {
                    setEinsatzDialog(true);
                  }}
                >
                  <LocalFireDepartmentTwoToneIcon />
                </Button>
              </Tooltip>
            )}

            {isSignedIn && (
              <Tooltip title={t('historyTooltip')}>
                <Button
                  color={historyModeActive ? 'error' : 'info'}
                  style={{
                    backgroundColor: '#fff',
                    marginLeft: 8,
                    marginRight: 8,
                  }}
                  onClick={() => {
                    setIsHistoryDialogOpen(true);
                  }}
                >
                  <HistoryIcon />
                </Button>
              </Tooltip>
            )}
            {!isSignedIn && (
              <FirecallLink href="/login" passHref>
                <Button color="inherit">{t('loginButton')}</Button>
              </FirecallLink>
            )}
            {isSignedIn && (
              <FirecallLink href="/profile" passHref>
                <Avatar alt={displayName} src={photoURL} />
              </FirecallLink>
            )}
          </Toolbar>
        </AppBar>
      </Box>
      {isHistoryDialogOpen && <HistoryDialog onClose={historyDialogClose} />}
      {einsatzDialog && <EinsatzDialog onClose={() => setEinsatzDialog(false)} />}
    </>
  );
}

export default HeaderBar;
