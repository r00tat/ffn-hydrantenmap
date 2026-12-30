'use client';

import { useEffect, useState } from 'react';
import { useFirecall } from '../../hooks/useFirecall';
import { useLiveLocationContext } from '../providers/LiveLocationProvider';
import { usePositionContext } from '../providers/PositionProvider';
import LiveLocationDialog from './LiveLocationDialog';
import LiveLocationStopConfirm from './LiveLocationStopConfirm';

/**
 * Starting and stopping the own live location, including the wait for a
 * position. Shared by the map button and the dashboard widget; the caller
 * renders `dialogs`.
 */
export default function useLiveLocationControl() {
  const { isSharing, settings, setSettings, start, stop } =
    useLiveLocationContext();
  const [, isPositionSet, , enableTracking, isPositionPending] =
    usePositionContext();
  const firecall = useFirecall();
  const [startOpen, setStartOpen] = useState(false);
  const [stopOpen, setStopOpen] = useState(false);
  const [pendingDialogOpen, setPendingDialogOpen] = useState(false);

  // Once the position arrives after a click, open the start dialog. If the
  // request fails (permission denied / unavailable) clear the pending flag.
  // Deferring via setTimeout keeps these reactive setState calls out of the
  // effect body proper (avoids react-hooks/set-state-in-effect).
  useEffect(() => {
    if (!pendingDialogOpen) return;
    if (isPositionSet) {
      const t = setTimeout(() => {
        setPendingDialogOpen(false);
        setStartOpen(true);
      }, 0);
      return () => clearTimeout(t);
    }
    if (!isPositionPending) {
      const t = setTimeout(() => {
        setPendingDialogOpen(false);
      }, 0);
      return () => clearTimeout(t);
    }
  }, [pendingDialogOpen, isPositionSet, isPositionPending]);

  const toggle = () => {
    if (isSharing) {
      setStopOpen(true);
      return;
    }
    if (!isPositionSet) {
      enableTracking();
      setPendingDialogOpen(true);
      return;
    }
    setStartOpen(true);
  };

  const handleStart = () => {
    setStartOpen(false);
    void start();
  };

  const handleStop = () => {
    void stop();
  };

  return {
    isSharing,
    isPending: isPositionPending || pendingDialogOpen,
    toggle,
    dialogs: (
      <>
        <LiveLocationDialog
          open={startOpen}
          onClose={() => setStartOpen(false)}
          firecallName={firecall.name}
          settings={settings}
          setSettings={setSettings}
          onStart={handleStart}
        />
        <LiveLocationStopConfirm
          open={stopOpen}
          onClose={() => setStopOpen(false)}
          onConfirm={handleStop}
        />
      </>
    ),
  };
}
