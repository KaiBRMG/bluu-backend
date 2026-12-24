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
import {
  hidePageSkeleton,
  isAppStart,
  isShellSplashUp,
  markAppStarted,
  startLoaderShownAt,
} from "@/lib/pageLoad";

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
  /** The start-up cover has lifted. */
  booted: boolean;
}

const BootLoaderContext = createContext<BootLoaderApi | null>(null);

/**
 * Decides when the start-up cover lifts. The cover itself is not drawn here: it
 * is the shell's loader, or `StartLoader` in the page's HTML, both of which are
 * on screen before any of this has downloaded. It stays until every registered
 * phase (auth, user data, page permissions, home widgets) has cleared and the
 * loader has had its minimum time; after that it never comes back.
 *
 * A new tab and a reload are full page loads too, but not the app starting: there
 * the frame's skeleton covers the window instead (lib/pageLoad.ts), only until
 * the frame is ready and with no minimum time.
 */
export function BootLoaderProvider({ children }: { children: React.ReactNode }) {
  // Client only (LazyProviders is ssr: false), so the cookie is there to read.
  // A shell drawing its own loader is always a start, even if the window was
  // reopened and the cookie is still there.
  const [appStart] = useState(() => isShellSplashUp() || isAppStart());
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

  // Minimum-display timer, counted from when the loader appeared, which is
  // before this mounted. Under the shell's loader that is taken as the start of
  // the page load, so it adds nothing to the shell's own minimum. It also bridges
  // any gap between boot phases.
  useEffect(() => {
    const shownFor = performance.now() - (startLoaderShownAt() ?? 0);
    const id = setTimeout(() => setMinElapsed(true), Math.max(0, MIN_LOADER_MS - shownFor));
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
    window.electronAPI?.app.started?.();
    if (!isAuthRoute) markAppStarted();
  }, [show, isAuthRoute]);

  return (
    <BootLoaderContext.Provider value={{ setPhase, booted }}>
      {children}
    </BootLoaderContext.Provider>
  );
}

/**
 * Registers a boot loading phase. While `loading` is true during the initial
 * boot, the start-up cover stays up. Cleared automatically on unmount.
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

/** True once the start-up cover has lifted, for something that must not play behind it. */
export function useBooted(): boolean {
  return useContext(BootLoaderContext)?.booted ?? false;
}

/** Holds a phase for as long as it is mounted, for a Suspense fallback. */
export function BootPhase({ name }: { name: string }) {
  useBootPhase(name, true);
  return null;
}
