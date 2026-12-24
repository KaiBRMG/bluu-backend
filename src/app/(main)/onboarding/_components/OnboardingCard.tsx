"use client";

import { useEffect, useState } from 'react';
import { LogOut } from 'lucide-react';
import { Button, Card, ProgressBar, Skeleton } from '@heroui/react';
import { useAuth } from '@/components/AuthProvider';
import { UserAvatar } from '@/components/people/UserAvatar';
import { useUserData } from '@/hooks/useUserData';
import { useTimerStatus } from '@/contexts/time-tracking/view';
import { clearPermissionsCache } from '@/lib/permissionsCache';
import { auth } from '@/firebase-config';
import { avatarSeed } from '@/lib/utils/avatar';
import { getOnboardingFlow, type OnboardingPath } from '../steps';
import { clearOnboardingStep, saveOnboardingStep } from '../resume';

/** How long sign-out will wait on the clock-out flush before giving up on it. */
const SIGN_OUT_FLUSH_TIMEOUT_MS = 2500;

/**
 * The user's full name — `firstName lastName` from the user doc. `displayName`
 * is only ever the first name (see `ensureUserExists`), so it is the fallback,
 * not the source.
 *
 * For **display text only**. Never seed an avatar from this — see `useAvatarSeed`.
 */
export function useFullName(): string {
  const { userData } = useUserData();
  if (!userData) return '';
  const full = `${userData.firstName ?? ''} ${userData.lastName ?? ''}`.trim();
  return full || userData.displayName || '';
}

/**
 * The string every avatar of the signed-in person is derived from — the same
 * `avatarSeed` the app frame uses, so the person looks the same crossing from
 * onboarding into the app (see `lib/utils/avatar.ts`).
 */
export function useAvatarSeed(): string {
  const { userData } = useUserData();
  const { user } = useAuth();
  return avatarSeed(userData, user);
}

/**
 * Onboarding is the one authenticated surface with no sidebar, so without this
 * a user who signed in with the wrong account would be stuck with no way out.
 * Mirrors `UserMenu`'s sign-out exactly — including the clock-out flush, so the
 * two paths can't drift (see time-tracking.md: leaving without pressing Clock
 * Out otherwise leaves the session open server-side).
 */
function SignOutButton() {
  const { clockOutAndFlush } = useTimerStatus();
  const [signingOut, setSigningOut] = useState(false);

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);

    // Time-boxed. The flush awaits a Firebase token refresh and a network call,
    // either of which can hang offline — and sign-out is the escape hatch from a
    // wedged flow, so bookkeeping must never be able to hold it up.
    try {
      await Promise.race([
        clockOutAndFlush(),
        new Promise<void>((resolve) => setTimeout(resolve, SIGN_OUT_FLUSH_TIMEOUT_MS)),
      ]);
    } catch (error) {
      console.error('[Onboarding] Clock-out on sign out failed (continuing):', error);
    }

    // Clear local session state BEFORE signing out, and never let a failure here
    // stop the rest. The onboarding resume position is deliberately KEPT — it is
    // keyed by uid, so signing back in picks the flow up where it was left.
    try {
      clearPermissionsCache();
      localStorage.removeItem('sessionToken');
    } catch (error) {
      console.error('[Onboarding] Clearing local session state failed:', error);
    }

    try {
      await auth.signOut();
    } catch (error) {
      console.error('[Onboarding] Sign out failed; reloading anyway:', error);
    }

    // A full document load, not a router push: it rebuilds the whole tree, so a
    // stuck effect, a wedged provider, or a permanently-null `userData` in the
    // onboarding flow cannot keep the user pinned to this screen. Signed out,
    // AuthWrapper renders Login.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign('/');
  };

  return (
    // `isPending`, not `isDisabled`: the button has focus at this moment.
    <Button variant="ghost" size="sm" isPending={signingOut} onPress={handleSignOut}>
      <LogOut aria-hidden="true" />
      {signingOut ? 'Signing out…' : 'Sign out'}
    </Button>
  );
}

interface OnboardingCardProps {
  /** This page's own path: its place in the user's flow drives the progress bar. */
  path: OnboardingPath;
  children: React.ReactNode;
  /** The form step needs more room than the narrative ones. */
  width?: 'default' | 'wide';
  /**
   * The welcome step presents identity itself, centred under its heading, and
   * the name step has no name to show yet: both pass `none`.
   */
  identity?: 'strip' | 'none';
  /** The step's actions, pinned to the card's bottom edge. */
  footer?: React.ReactNode;
}

export default function OnboardingCard({
  path,
  children,
  width = 'default',
  identity = 'strip',
  footer,
}: OnboardingCardProps) {
  const seed = useAvatarSeed();
  const name = useFullName();
  const { user } = useAuth();
  const uid = user?.uid;
  const { userData } = useUserData();
  const flow = getOnboardingFlow(userData);
  const step = flow.findIndex((s) => s.path === path);
  // One step has no progress to show. Nor does a page outside this user's flow.
  const showProgress = flow.length > 1 && step >= 0;

  // Record this step as the resume point, so re-entering the app (window
  // closed, macOS "Quit & Reopen" after a permission grant, a crash) lands here
  // rather than at the start of the flow. The terminal step clears it — by then
  // onboarding is complete and the guard never resumes anyone. See resume.ts.
  useEffect(() => {
    if (!uid) return;
    if (path === '/onboarding/done') {
      clearOnboardingStep(uid);
    } else {
      saveOnboardingStep(uid, path);
    }
  }, [uid, path]);

  const progressLabel = showProgress ? `Step ${step + 1} of ${flow.length} · ${flow[step].label}` : '';

  return (
    // A flex column capped at the viewport: header and footer hold their size,
    // the body takes what's left and scrolls inside instead of growing the page.
    <Card
      className={`max-h-full w-full gap-0 overflow-hidden p-0 ${width === 'wide' ? 'max-w-2xl' : 'max-w-lg'}`}
    >
      <div className="shrink-0 border-b border-separator px-6 py-5 sm:px-8">
        {/* Sign-out is absolutely placed so the wordmark stays centred. */}
        <div className="relative">
          {/* eslint-disable-next-line @next/next/no-img-element -- a static SVG; next/image adds nothing here */}
          <img src="/logo/bluu_long.svg" alt="Bluu" className="mx-auto h-8 w-auto" />
          <div className="absolute inset-y-0 right-0 flex items-center">
            <SignOutButton />
          </div>
        </div>

        {(showProgress || identity === 'strip') && (
          <div className="mt-4 flex items-center justify-between gap-4">
            {/* The bar carries the same words as its name, so this copy is visual only. */}
            <span className="truncate text-sm font-medium" aria-hidden="true">
              {showProgress ? progressLabel : ''}
            </span>
            {identity === 'strip' &&
              (userData ? (
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate text-sm text-muted">{name}</span>
                  <UserAvatar name={seed} photoURL={userData.photoURL} className="size-6 text-xs" />
                </span>
              ) : (
                <Skeleton className="h-6 w-32 rounded-md" />
              ))}
          </div>
        )}

        {showProgress && (
          <ProgressBar
            className="mt-2"
            size="sm"
            aria-label={progressLabel}
            value={step + 1}
            maxValue={flow.length}
            valueLabel={progressLabel}
          >
            <ProgressBar.Track>
              <ProgressBar.Fill />
            </ProgressBar.Track>
          </ProgressBar>
        )}
      </div>

      {/* `min-h-0` lets this shrink below its content, so it (or a child marked
          `flex-1 overflow-y-auto`, the details form) becomes the scroller. */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-6 py-6 sm:px-8">{children}</div>

      {footer && <div className="shrink-0 border-t border-separator px-6 py-4 sm:px-8">{footer}</div>}
    </Card>
  );
}
