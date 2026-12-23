"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { usePathname } from "next/navigation";
import * as Sentry from "@sentry/nextjs";
import LoadingScreen from "@/components/LoadingScreen";
import { hidePageSkeleton, isAppStart, markAppStarted } from "@/lib/pageLoad";

// Minimum time the boot loader stays up so its animation plays at least one full
// cycle, even if everything is ready sooner. Aesthetic floor, not a fixed
// duration — if loading takes longer, the loader simply stays until it's ready.
// Also bridges the brief hand-offs between boot phases (auth → data → widgets)
// so the loader never blinks while one phase clears before the next registers.
const MIN_LOADER_MS = 3000;

// Hard ceiling on the boot loader. No single phase should ever be able to wedge
// the entire app behind the loader with no escape: if something at boot never
// resolves (e.g. Firebase auth/Firestore unreachable on a fresh device, a
// blocked googleapis.com, a thrown async callback), force the loader to lift
// after this long and let the app render its login/skeleton state underneath.
const MAX_LOADER_MS = 20000;

// What a tab or a reload waits for: sign-in and the frame. The page then loads
// behind its own skeletons, so its phases do not count.
const FRAME_PHASES = new Set(["auth", "route", "app-data"]);

interface BootLoaderApi {
  /** Add/remove a keyed loading phase. While any phase is pending (or the
   *  minimum display time hasn't elapsed), the boot loader stays up. */
  setPhase: (key: string, loading: boolean) => void;
}

const BootLoaderContext = createContext<BootLoaderApi | null>(null);

/**
 * Renders a single, persistent boot LoadingScreen above the entire app so the
 * loader's <video> element stays mounted for the whole boot — no remount, no
 * animation restart, no flicker. The loader covers the app until every
 * registered phase (auth, user data, page permissions, home widgets) has
 * cleared and the minimum display time has elapsed. Once that first boot
 * completes, the loader never reappears (in-app navigation uses each view's own
 * skeletons) until the app is started again.
 *
 * A new tab and a reload are full page loads too, but not the app starting: there
 * the frame's skeleton covers the window instead (lib/pageLoad.ts), only until
 * the frame is ready and with no minimum time.
 */
export function BootLoaderProvider({ children }: { children: React.ReactNode }) {
  // Client only (LazyProviders is ssr: false), so the cookie is there to read.
  const [appStart] = useState(isAppStart);
  const phases = useRef<Set<string>>(new Set());
  // Start pending: the app always boots in a loading state, before any phase
  // has had a chance to register.
  const [hasPending, setHasPending] = useState(true);
  const [minElapsed, setMinElapsed] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [booted, setBooted] = useState(false);

  // Auth/onboarding routes are standalone pages (OAuth redirect, revoked,
  // onboarding) with their own UI — and some, like /auth/callback, run in the
  // system browser and sit idle after handing off to the Electron deep link.
  // The app boot loader (and its failsafe) has no business running there: it
  // would just overlay those pages and, on an idle tab, trip the failsafe
  // ceiling after MAX_LOADER_MS as a false positive. Skip the loader entirely.
  const pathname = usePathname();
  const isAuthRoute =
    !!pathname &&
    (pathname.startsWith('/auth/') || pathname.startsWith('/onboarding/'));

  const setPhase = useCallback((key: string, loading: boolean) => {
    if (!appStart && !FRAME_PHASES.has(key)) return;
    const set = phases.current;
    const had = set.has(key);
    if (loading === had) return; // no change
    if (loading) set.add(key);
    else set.delete(key);
    setHasPending(set.size > 0);
  }, [appStart]);

  // Children's effects run first, so every phase that is loading has registered by
  // now. With none, nothing would ever report a change and the loader would stay
  // until its failsafe: the usual case for a tab whose sign-in and permissions
  // were ready before this mounted.
  useEffect(() => {
    setHasPending(phases.current.size > 0);
  }, []);

  // Minimum-display timer, anchored to app start (when the loader first appears).
  useEffect(() => {
    const id = setTimeout(() => setMinElapsed(true), MIN_LOADER_MS);
    return () => clearTimeout(id);
  }, []);

  // Failsafe ceiling: lift the loader after MAX_LOADER_MS so a stuck phase can
  // never trap the user on a black screen forever. Gated on `booted` so the
  // timer is cancelled the moment boot completes normally — otherwise it would
  // fire on every healthy session that simply stays open past MAX_LOADER_MS,
  // reporting a false "ceiling hit" with no phases actually pending.
  useEffect(() => {
    if (booted || isAuthRoute) return;
    const id = setTimeout(() => {
      // Still not booted after MAX_LOADER_MS. Only report if a phase is actually
      // still pending — a genuinely stuck boot. If nothing is pending we just
      // lift silently (defensive: avoids any residual false "ceiling hit").
      const pendingPhases = Array.from(phases.current);
      if (pendingPhases.length > 0) {
        // The auth-level timeout (12s) normally fires first, so reaching here is
        // a sign a different phase is stuck — report which ones.
        Sentry.captureMessage('Boot loader hit failsafe ceiling', {
          level: 'error',
          tags: { area: 'auth-boot', reason: 'boot-loader-timeout' },
          extra: { maxLoaderMs: MAX_LOADER_MS, pendingPhases },
        });
      }
      setTimedOut(true);
    }, MAX_LOADER_MS);
    return () => clearTimeout(id);
  }, [booted, isAuthRoute]);

  const show = !isAuthRoute && !booted && !timedOut && (hasPending || (appStart && !minElapsed));

  // Latch the boot as complete the first time everything is ready, so the loader
  // never reappears for the rest of the session.
  useEffect(() => {
    if (!show) setBooted(true);
  }, [show]);

  // Before paint, so the page and its skeleton swap in one frame.
  useLayoutEffect(() => {
    if (show) return;
    hidePageSkeleton();
    // The shell keeps its sidebar back until now, so it appears with the page.
    window.electronAPI?.shellSidebar?.reveal();
    if (!isAuthRoute) markAppStarted();
  }, [show, isAuthRoute]);

  return (
    <BootLoaderContext.Provider value={{ setPhase }}>
      {children}
      {show && appStart && <LoadingScreen />}
    </BootLoaderContext.Provider>
  );
}

/**
 * Registers a boot loading phase. While `loading` is true during the initial
 * boot, the persistent LoadingScreen stays up. Cleared automatically on unmount.
 * After boot completes this is a no-op as far as the loader is concerned.
 */
export function useBootPhase(key: string, loading: boolean) {
  const ctx = useContext(BootLoaderContext);
  useEffect(() => {
    if (!ctx) return;
    ctx.setPhase(key, loading);
    return () => ctx.setPhase(key, false);
  }, [ctx, key, loading]);
}

/** Holds a phase for as long as it is mounted, for a Suspense fallback. */
export function BootPhase({ name }: { name: string }) {
  useBootPhase(name, true);
  return null;
}
