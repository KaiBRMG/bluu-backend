'use client';

import { useEffect, useState } from 'react';
import { ScreenShareOff } from 'lucide-react';
import { AlertDialog } from '@heroui/react';
import { fmtRemaining } from '../_lib/format';
import type { ScreenShare } from '../_lib/useScreenShare';
import { ShareButton } from './ShareButton';

/**
 * Covers the task room while the screen is not shared — after "Stop sharing",
 * or after a refresh (a share never survives one, and only a click can start
 * another). It cannot be dismissed, and its backdrop is solid: the brief must
 * not be readable while nothing is recorded. The clock does not stop: pausing
 * it would make stopping the share a way to buy time. The server refuses edit
 * uploads on its own once no recent segment has arrived, so this is the
 * explanation, not the enforcement.
 */
export function ScreenLock({ share, deadlineMs, now }: { share: ScreenShare; deadlineMs: number; now: () => number }) {
  const [remaining, setRemaining] = useState(() => deadlineMs - now());
  useEffect(() => {
    const id = window.setInterval(() => setRemaining(deadlineMs - now()), 500);
    return () => window.clearInterval(id);
  }, [deadlineMs, now]);

  return (
    <AlertDialog.Backdrop isOpen className="bg-background">
      <AlertDialog.Container size="md">
        <AlertDialog.Dialog>
          <AlertDialog.Header>
            <AlertDialog.Icon status="warning"><ScreenShareOff className="size-5" aria-hidden /></AlertDialog.Icon>
            <AlertDialog.Heading>Share your screen to continue</AlertDialog.Heading>
          </AlertDialog.Header>
          <AlertDialog.Body className="flex flex-col gap-3">
            <p>
              Your screen is not being shared, so the test is locked. The clock is still running, and everything you have
              already uploaded is kept.
            </p>
            <p>If you refreshed the page, share again. Uploads work again a few seconds after the recording resumes.</p>
            <p>
              Time left <span className="ml-1 text-2xl font-semibold text-foreground tabular-nums">{fmtRemaining(remaining)}</span>
            </p>
            <ShareButton share={share} autoFocus fullWidth onPress={() => void share.request()} />
          </AlertDialog.Body>
        </AlertDialog.Dialog>
      </AlertDialog.Container>
    </AlertDialog.Backdrop>
  );
}
