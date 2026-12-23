"use client";

import { useEffect, useRef, useState } from 'react';
import { useAuth } from './AuthProvider';
import { useUserData } from '@/hooks/useUserData';
import { useTimeTrackingContext } from '@/contexts/TimeTrackingContext';
import Login from './Login';
import { usePathname, useRouter } from 'next/navigation';
import { auth } from '@/firebase-config';
import { useBootPhase } from '@/contexts/BootLoaderContext';
import {
  computeDynamicSize,
  readSavedSize,
  saveSize,
  clearSavedSize,
  readWorkArea,
  fitToWorkArea,
} from '@/lib/windowSize';
import { getOnboardingRedirect } from '@/app/(main)/onboarding/resume';
import { shellTabLimit } from '@/lib/services/shellConfig';
import { dateLikeToMs, isAccessBlocked } from '@/lib/userAccess';

export default function AuthWrapper({ children }: { children: React.ReactNode }) {
  const { user, loading, revokedRedirect } = useAuth();
  const { userData, loading: userDataLoading, displaced } = useUserData();
  const { clockOutAndFlush, displayState, isHydrating } = useTimeTrackingContext();
  const pathname = usePathname();
  const router = useRouter();

  // Guards the displaced handler against a re-run (StrictMode, or a re-render
  // before signOut settles) firing a second clock-out.
  const hasHandledDisplacedRef = useRef(false);

  // Hold the boot loader while Firebase auth resolves.
  useBootPhase('auth', loading);

  const isLoggedIn = !!user;
  const uid = user?.uid;
  const prevIsLoggedInRef = useRef<boolean>(isLoggedIn);
  const hasSignaledReady = useRef(false);

  // Routes that render with no internal-employee session at all: the OAuth pages
  // and the creator portal (which runs its own auth context). The `/creator`
  // check must be segment-bounded — a bare startsWith('/creator') would also
  // swallow the internal staff pages at `/creator-portal/*` and silently skip session
  // enforcement there.
  const isUnauthenticatedRoute =
    pathname?.startsWith('/auth/') ||
    pathname === '/creator' ||
    pathname?.startsWith('/creator/');

  // Onboarding IS an authenticated surface, so session enforcement (revocation,
  // displacement) must run there. Only the
  // onboarding guard itself skips it, or it would redirect in a loop.
  const isOnboardingRoute = pathname?.startsWith('/onboarding/');

  // Signal the Electron main process that React has mounted and auth state has resolved.
  // Fires once per session — gives main.js a hook to dismiss splash screens or log readiness.
  useEffect(() => {
    if (loading) return;
    if (hasSignaledReady.current) return;
    hasSignaledReady.current = true;
    if (typeof window !== 'undefined' && window.electronAPI) {
      window.electronAPI.app.signalReady?.();
    }
  }, [loading]);

  // The embed bar draws no controls at sign-in and one fixed tab in onboarding.
  useEffect(() => {
    if (loading) return;
    const shellTabs = window.electronAPI?.shellTabs;
    const mode = { signedIn: isLoggedIn, onboarding: !!isOnboardingRoute };
    shellTabs?.setMode(mode);
    if (!shellTabs || !uid || isOnboardingRoute) return;
    // How many tabs they may have is a rollout switch, so it is asked for on every load.
    let cancelled = false;
    void shellTabLimit(uid).then(maxTabs => {
      if (!cancelled && maxTabs !== undefined) shellTabs.setMode({ ...mode, maxTabs });
    });
    return () => { cancelled = true; };
  }, [loading, isLoggedIn, uid, isOnboardingRoute]);

  // Redirect to revoked page if AuthProvider detected isActive=false at login time
  useEffect(() => {
    if (revokedRedirect) {
      router.replace('/auth/revoked');
    }
  }, [revokedRedirect, router]);

  // Control window sizing + resizability based on login state.
  // On login: restore the remembered size (fitted to the display the window is actually
  // on), or size dynamically to 85%×80% of that work area when there is none. On logout:
  // forget the remembered size so the next login re-runs the dynamic sizing, and re-lock
  // the window for the login page.
  // Once per sign-in, not per page load: a reload is one click on the embed bar and must
  // not move the window. Only the sign-in window is locked, so a resizable one is done.
  // (Shells before 1.2.0 do not say, and are sized on every load.)
  useEffect(() => {
    if (prevIsLoggedInRef.current === isLoggedIn) return;
    prevIsLoggedInRef.current = isLoggedIn;

    if (typeof window === 'undefined' || !window.electronAPI?.window) return;
    const windowApi = window.electronAPI.window;

    if (!isLoggedIn) {
      clearSavedSize();
      windowApi.setResizable(false);
      return;
    }

    let cancelled = false;
    (async () => {
      const [workArea, state] = await Promise.all([readWorkArea(), windowApi.getState?.()]);
      if (cancelled || state?.resizable) return;

      // A saved size exists only if the user manually resized. Its presence is what
      // suppresses auto-sizing; logout clears it, so the next login auto-sizes again.
      const saved = readSavedSize();
      const size = saved ? fitToWorkArea(saved, workArea) : computeDynamicSize(workArea);

      // Resizable first — maximize() is a no-op on a locked window.
      windowApi.setResizable(true);
      windowApi.setSize(size.width, size.height);
      if (saved?.maximized) windowApi.maximize?.();
    })();

    return () => {
      cancelled = true;
    };
  }, [isLoggedIn]);

  // Persist the window size ONLY when the user resizes it by hand (Electron + logged in).
  // This must not listen to the DOM `resize` event: that also fires for the auto-size we
  // issue on login, which would persist the auto-sized value and stop auto-sizing from
  // ever running again. `onUserResized` is emitted by the main process for a finished
  // user drag / maximize / unmaximize only, and reports the last **non-maximized** size
  // alongside the maximize flag (maximized bounds exceed the display on Windows).
  //
  // Absent on installed builds predating this IPC — those simply never persist a size and
  // auto-size on every launch, which is the correct default rather than a regression.
  useEffect(() => {
    if (!isLoggedIn) return;
    if (typeof window === 'undefined') return;
    const windowApi = window.electronAPI?.window;
    if (!windowApi?.onUserResized) return;

    windowApi.onUserResized((state) => {
      saveSize(state.width, state.height, state.isMaximized);
    });
    return () => windowApi.removeUserResizedListener?.();
  }, [isLoggedIn]);

  // An end date passes without any write to the doc, so nothing would re-run the
  // kill switch below. Wake it at that moment. Capped: setTimeout overflows past
  // ~24 days and would fire at once.
  const expiresAtMs = dateLikeToMs(userData?.accessExpiresAt);
  const [expiryTick, setExpiryTick] = useState(0);
  useEffect(() => {
    if (expiresAtMs === null) return;
    const delay = expiresAtMs - Date.now();
    if (delay <= 0) return;
    const timer = setTimeout(() => setExpiryTick((n) => n + 1), Math.min(delay + 1000, 86_400_000));
    return () => clearTimeout(timer);
  }, [expiresAtMs, expiryTick]);

  // Mid-session kill-switch: fires when an admin revokes access while the user is
  // logged in, or when their end date passes.
  // useUserData uses onSnapshot — 0 extra reads while nothing changes.
  useEffect(() => {
    if (!user || userDataLoading || isUnauthenticatedRoute) return;
    if (userData && isAccessBlocked(userData)) {
      auth.signOut().then(() => {
        router.replace('/auth/revoked');
      });
    }
  }, [userData, userDataLoading, user, isUnauthenticatedRoute, router, expiryTick]);

  // Single active session enforcement: sign out and redirect if another device logged in.
  // The timer is clocked out first — a displaced user cannot reach the Clock Out button,
  // so without this their session stays open (and renders as live) until the daily
  // stale-session Cloud Function closes it hours later.
  useEffect(() => {
    if (!user || userDataLoading || isUnauthenticatedRoute) return;
    if (!displaced || hasHandledDisplacedRef.current) return;
    hasHandledDisplacedRef.current = true;

    (async () => {
      try {
        await clockOutAndFlush();
      } catch (err) {
        console.error('[AuthWrapper] Clock-out on displaced logout failed:', err);
      }
      localStorage.removeItem('sessionToken');
      await auth.signOut();
      router.replace('/auth/displaced');
    })();
  }, [displaced, userDataLoading, user, isUnauthenticatedRoute, router, clockOutAndFlush]);

  // Onboarding guard: redirect an incomplete user into the flow — and RESUME it.
  // An unfinished run is kept, not discarded: closing the window, a macOS
  // "Quit & Reopen" after granting Screen Recording, or a crash brings the user
  // back to the step they left (recorded per uid on this device by
  // OnboardingCard — see onboarding/resume.ts). The flags still decide the
  // floor: no terms accepted → the terms step, whatever was recorded.
  //
  // Only a freelancer who has clocked in before and was then converted to an
  // employee can reach this mid-shift, so only they wait for the clock-out.
  const mayBeOnShift =
    userData?.hasCompletedTrackingSetup === true && (isHydrating || displayState !== 'clocked-out');
  useEffect(() => {
    if (!user || userDataLoading || isUnauthenticatedRoute || isOnboardingRoute) return;
    if (!userData || mayBeOnShift) return;

    const target = getOnboardingRedirect(user.uid, userData);
    if (target) router.replace(target);
  }, [userData, userDataLoading, user, isUnauthenticatedRoute, isOnboardingRoute, mayBeOnShift, router]);

  // While auth resolves, render nothing — the persistent boot loader (rendered by
  // BootLoaderProvider above this component) covers the screen.
  if (loading) {
    return null;
  }

  // Only the OAuth pages and the creator portal render without a session.
  // Onboarding must fall through to the `!user` check below — it used to be
  // grouped with them, which meant signing out from an onboarding step cleared
  // the session but kept rendering the step, so the button looked inert.
  if (isUnauthenticatedRoute) {
    return <>{children}</>;
  }

  if (!user) {
    return <Login />;
  }

  return <>{children}</>;
}
