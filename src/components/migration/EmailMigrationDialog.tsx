'use client';

import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Check, Mail } from 'lucide-react';
import { Alert, Button, Spinner } from '@heroui/react';
import { BlockingDialog } from '@/components/BlockingDialog';
import { useAuth } from '@/components/AuthProvider';
import { useUserData } from '@/hooks/useUserData';
import { useTimeTrackingContext } from '@/contexts/TimeTrackingContext';
import {
  shouldPromptEmailMigration,
  shouldPromptEmailReversal,
  shouldPromptEmailCorrection,
} from '@/lib/emailMigrationConfig';

/**
 * The one-time prompt moving a user off their `@bluurock.com` address onto their
 * own Google account.
 *
 * **Who sees it is decided entirely by `emailMigrationConfig.ts`** — this
 * component only renders the decision. The card is non-dismissible, but the
 * gating is deliberately gentle in two ways:
 *
 *  1. **Never mid-shift.** The dialog only ever arms while `displayState` is
 *     `'clocked-out'`, re-checked for the whole app session rather than once at
 *     start-up — so someone who clocks out partway through a long-running
 *     session (never fully quitting the app between shifts) still gets caught,
 *     instead of being stranded until a relaunch that may not happen for days.
 *     (An earlier version latched the decision once at boot, mirroring what
 *     `UpdateAvailableBanner` did at the time; that left anyone who kept the
 *     app open across shifts permanently unprompted. The update banner has
 *     since been moved onto this same pattern for exactly that reason.)
 *  2. **Self-clearing.** The gate tests `workEmail` for the company domain, so
 *     the card disappears the moment the migration lands — `useUserData` is a
 *     live snapshot, so that happens without a reload.
 *
 * ── How the browser round-trip works without an Electron build ──────────────
 * `window.open` on a `_blank` target is intercepted by the shell's
 * `setWindowOpenHandler` and opened in the system browser; the existing
 * `/auth/callback` page deep-links the code back as `bluu://callback?code=…`,
 * which the main process forwards to the renderer as `oauth-callback`. So this
 * component listens on the *same* IPC channel `Login` uses.
 *
 * That is safe only because the two never coexist: `Login` renders when there is
 * no session, this card only when there is one. `removeOAuthListeners` is
 * `removeAllListeners` on those channels, so if they ever did overlap, whichever
 * unmounted last would tear out the other's handler. Keep them mutually
 * exclusive.
 *
 * ── It also renders the reversal and the correction ─────────────────────────
 * A user migrated by mistake gets the same card pointing the other way ("sign
 * back in with your @bluurock.com account"); a user who migrated onto the wrong
 * *personal* account gets it pointing sideways ("sign in with the right one").
 * That is **one component with a direction**, not three components, and
 * deliberately so: each would listen on the same `oauth-callback` channel, and
 * `removeOAuthListeners` is `removeAllListeners` — two mounted copies would tear
 * out each other's handler, exactly the hazard described above for `Login`. The
 * three gates are mutually exclusive by construction (the reversal cohort is
 * excluded from both of the others; a correction user holds no company address
 * so cannot match the forward gate), and `direction` picks whichever matched.
 */

type Phase = 'intro' | 'waiting' | 'saving' | 'done' | 'error';
type Direction = 'migrate' | 'revert' | 'correct';

export default function EmailMigrationDialog() {
  const { user } = useAuth();
  const { userData } = useUserData();
  const { displayState, isHydrating } = useTimeTrackingContext();

  const [armed, setArmed] = useState(false);
  const [phase, setPhase] = useState<Phase>('intro');
  const [error, setError] = useState<string | null>(null);

  const isReversal = shouldPromptEmailReversal(userData);
  const isCorrection = !isReversal && shouldPromptEmailCorrection(userData);
  const shouldPrompt = isReversal || isCorrection || shouldPromptEmailMigration(userData);

  // Latched at arm time: once the round-trip is running, the gate that started
  // it goes false the moment the write lands, and the 'done' copy must still
  // say which direction just happened.
  const [direction, setDirection] = useState<Direction>('migrate');

  // Re-checked for the whole session (not latched once at boot): arm the
  // instant the user is clocked-out AND the cohort gate says to prompt them.
  // `armed` itself is the guard against re-firing — once true, this effect is
  // a no-op for the rest of the session, and the dialog is non-dismissible
  // short of finishing migration (which flips `shouldPrompt` to false via the
  // live `workEmail` snapshot, so there is nothing left to re-arm).
  //
  // Still never interrupts a shift: the only trigger condition is
  // `displayState === 'clocked-out'`, so a user who is currently clocked in
  // sees nothing — this just stops requiring that they *already* be
  // clocked-out at the exact moment the app finished hydrating.
  useEffect(() => {
    if (armed) return;
    if (isHydrating) return;
    if (!userData) return;
    if (!shouldPrompt) return;
    if (displayState !== 'clocked-out') return;
    setDirection(isReversal ? 'revert' : isCorrection ? 'correct' : 'migrate');
    setArmed(true);
  }, [armed, isHydrating, userData, displayState, shouldPrompt, isReversal, isCorrection]);

  const handleCode = useCallback(async (code: string) => {
    setPhase('saving');
    setError(null);
    try {
      if (!user) throw new Error('Your session expired. Please sign in again.');
      const idToken = await user.getIdToken();
      const res = await fetch('/api/auth/migrate-email', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        // `migrate` is the default on the server, so it is sent as no mode at
        // all — keeps the original request shape untouched.
        body: JSON.stringify({ code, mode: direction === 'migrate' ? undefined : direction }),
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || 'Something went wrong. Please try again.');
        setPhase('error');
        return;
      }

      setPhase('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
      setPhase('error');
    }
  }, [user, direction]);

  // Listen for the code coming back from the system browser.
  useEffect(() => {
    if (!armed) return;
    const api = typeof window !== 'undefined' ? window.electronAPI : undefined;
    if (!api?.auth) return;

    api.auth.onOAuthCallback((code: string) => { void handleCode(code); });
    api.auth.onOAuthError((oauthError: string) => {
      setError(`Google sign-in failed: ${oauthError}`);
      setPhase('error');
    });

    return () => api.auth.removeOAuthListeners();
  }, [armed, handleCode]);

  const startOAuth = () => {
    setPhase('waiting');
    setError(null);
    // `_blank` → setWindowOpenHandler → shell.openExternal. No native change
    // needed, which is why this whole migration ships as a web deploy.
    window.open(`/auth/google?mode=${direction}`, '_blank', 'noopener,noreferrer');
  };

  if (!armed) return null;

  const done = phase === 'done';
  const title = done ? 'You’re all set'
    : direction === 'revert' ? 'Switch back to your company email'
    : direction === 'correct' ? 'Switch to the right personal email'
    : 'Switch to your personal email';
  const company = <span className="whitespace-nowrap">@bluurock.com</span>;
  const signedInAs = <strong>{userData?.workEmail}</strong>;

  return (
    <BlockingDialog
      title={title}
      icon={done ? Check : Mail}
      status={done ? 'success' : 'accent'}
      footer={done ? (
        // The gate stops matching once the snapshot lands, so the dialog closes
        // itself. This is for anyone who wants to acknowledge it.
        <Button onPress={() => setArmed(false)}>Continue to Bluu Backend</Button>
      ) : (
        <Button isPending={phase === 'waiting' || phase === 'saving'} onPress={startOAuth}>
          {phase === 'error' ? 'Try again' : 'Continue with Google'}
          <ArrowRight />
        </Button>
      )}
    >
      {done ? (
        <p>
          Bluu Backend now uses {signedInAs}. Use that account the next time you sign in. Your{' '}
          {direction === 'revert' ? 'personal address' : direction === 'correct' ? 'previous address' : <>{company} address</>}{' '}
          will no longer work.
        </p>
      ) : direction === 'revert' ? (
        <p>
          Your login was switched to a personal Google account by mistake. Sign in with your {company}{' '}
          account and we’ll switch it back.
        </p>
      ) : direction === 'correct' ? (
        <p>
          Your login is set to {signedInAs}, which isn’t the account you meant to use. Sign in with the
          correct personal Google account and we’ll switch it over.
        </p>
      ) : (
        <p>
          We’re moving everyone off company email addresses. Sign in with your own Google account and
          we’ll switch your Bluu Backend login over to it.
        </p>
      )}
      {!done && <p className="text-muted">You’ll stay signed in. Nothing else about your account changes.</p>}
      {(phase === 'waiting' || phase === 'saving') && (
        <p role="status" className="flex items-center gap-2 text-muted">
          <Spinner size="sm" color="current" />
          {phase === 'waiting' ? 'Waiting for you to finish in your browser…' : 'Updating your account…'}
        </p>
      )}
      {phase === 'error' && error && (
        <Alert status="danger" role="alert">
          <Alert.Indicator />
          <Alert.Content><Alert.Description>{error}</Alert.Description></Alert.Content>
        </Alert>
      )}
    </BlockingDialog>
  );
}
