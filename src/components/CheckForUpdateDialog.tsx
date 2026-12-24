'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CircleCheck, Download, Globe, RefreshCw, TriangleAlert, type LucideIcon } from 'lucide-react';
import { canAutoUpdate, getAppInfo } from '@/lib/appVersion';
import { compareSemver } from '@/lib/semver';
import { fetchLatestRelease } from '@/lib/updateCheck';
import { APP_UPDATE, fetchAppUpdateConfig } from '@/lib/appUpdateConfig';
import { setUpdateInFlight } from '@/lib/updateInFlight';
import { useTimeTrackingContext } from '@/contexts/TimeTrackingContext';
import { useAuth } from '@/components/AuthProvider';
import { describeUpdateError } from '@/lib/updateErrors';
import { UpdateProgress } from '@/components/UpdateProgress';
import { AlertDialog, Button, Spinner } from '@heroui/react';

/**
 * **The user-initiated update check** — the "Check for Update" item in the user
 * menu. Always opens, on both platforms, and always ends in a definite answer.
 *
 * ## Why this is not `UpdateAvailableBanner`
 *
 * That component is a **push**: `APP_UPDATE` decides who is nudged, it only ever
 * appears while the user is clocked out, and a platform it does not target sees
 * nothing at all. It answers "is anybody being told to update?".
 *
 * This is a **pull**, and it answers the question the user actually pressed the
 * button to ask — "am I on the latest version?" — which the config cannot
 * answer. `APP_UPDATE.win` is `null` most of the time; a `null` entry means "we
 * are not nudging Windows", never "there is nothing newer". Reading the config
 * here would tell a Windows user on v0.12.0 that they are current while v0.14.2
 * sits on the releases page. So the fact comes from the **GitHub releases feed**
 * (`/api/app-update/latest`), which is the same thing `electron-updater` reads
 * and the same place the installers are actually uploaded to.
 *
 * `appUpdateConfig.ts` keeps exactly one job after this: **pushing** — forced
 * (`compulsory`) and persistent dismissible prompts. It is not consulted below
 * except for `downloadUrl`, and that is read live rather than from the bundled
 * constant for the usual stale-renderer reason (rule 9c).
 *
 * ## The four outcomes, all of them graceful
 *
 * | Outcome | Shown when |
 * |---|---|
 * | **Up to date** | installed >= latest published release |
 * | **Update available** | installed < latest. Delivery differs per platform, below |
 * | **Couldn't check** | the releases feed was unreachable — never dressed up as "up to date" |
 * | **Not the desktop app** | opened in a browser, where there is nothing to update |
 *
 * An Electron build too old to expose `app.getVersion()` also lands on
 * "couldn't check": with no installed version there is nothing to compare, and
 * claiming either answer would be a guess.
 *
 * ## Delivery follows the same hard platform rule as the banner
 *
 * - **A shell that updates in place never gets the download link** — macOS
 *   always, Windows from v1.0.0 (`canAutoUpdate`). `electron-updater` is the
 *   only sanctioned path there: a hand reinstall over a running signed app is
 *   how users end up on the wrong architecture (the x64 `.dmg` carries no arch
 *   suffix) or on a build that quietly stops auto-updating. Pressing Check for
 *   Update asks the shell to re-run its GitHub check (`updater.check()`) and
 *   then polls `getPending()`; once the shell answers, the dialog grows a real
 *   **Download and install** button with a progress bar. Until it does, the
 *   dialog says so rather than offering an action that does not exist.
 * - **A Windows shell older than 1.0.0 opens `downloadUrl`** for a hand
 *   reinstall. Those builds were self-signed and `registerAutoUpdater` returns
 *   early there, so every `updater.*` call here is both feature-detected and
 *   `catch`-guarded: the preload exposes the methods while main registers no
 *   handler, and the `invoke` rejects.
 *
 * ## Interaction with a running shift
 *
 * Checking is always safe and never blocked. **Installing** is not: it restarts
 * the app. The shell's `updater:before-install` handler in `TimeTrackingContext`
 * clocks the user out and flushes the session first, so no time is lost — but
 * the user is told that is about to happen before they press the button rather
 * than after.
 */

/** How often the in-app path re-reads the shell's check, and for how long. */
const PENDING_POLL_INTERVAL_MS = 1500;
const PENDING_POLL_WINDOW_MS = 45_000;

type Outcome =
  | 'checking'       // the releases feed hasn't answered yet
  | 'up-to-date'
  | 'available'
  | 'unavailable'    // couldn't reach the feed, or the build can't report a version
  | 'not-desktop';

/** Sub-state of the in-app download. */
type Phase = 'idle' | 'waiting' | 'relaunch' | 'ready' | 'downloading' | 'installing' | 'error';

const HEADINGS: Record<Exclude<Outcome, 'checking'>, { title: string; icon: LucideIcon; status: 'success' | 'accent' | 'warning' }> = {
  'up-to-date': { title: 'You’re up to date', icon: CircleCheck, status: 'success' },
  available: { title: 'Update available', icon: Download, status: 'accent' },
  unavailable: { title: 'Couldn’t check for updates', icon: TriangleAlert, status: 'warning' },
  'not-desktop': { title: 'Desktop app only', icon: Globe, status: 'accent' },
};

export default function CheckForUpdateDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { user } = useAuth();
  const { displayState } = useTimeTrackingContext();

  const [outcome, setOutcome] = useState<Outcome>('checking');
  const [current, setCurrent] = useState<string | null>(null);
  const [latest, setLatest] = useState<string | null>(null);
  // Whether this shell installs in place — macOS always, Windows from v1.0.0.
  // Asked of the shell (`canAutoUpdate`), never inferred from the platform.
  const [inApp, setInApp] = useState(false);
  const [downloadUrl, setDownloadUrl] = useState(APP_UPDATE.downloadUrl);

  const [phase, setPhase] = useState<Phase>('idle');
  const [pollExhausted, setPollExhausted] = useState(false);
  const [percent, setPercent] = useState(0);
  const [transferred, setTransferred] = useState(0);
  const [total, setTotal] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Bumped on every press of Check again — a fresh check and a fresh polling
  // window, without the effects having to share a "should I re-run" flag.
  const [nonce, setNonce] = useState(0);
  const runningRef = useRef(false);
  // The newest release in the feed, for the polling effect below.
  const releasedRef = useRef<string | null>(null);
  // Read by the polling effect below, which must NOT depend on `phase`: it sets
  // `phase` itself, so a `phase` dependency would tear down and restart its own
  // interval on every transition it caused.
  const phaseRef = useRef<Phase>('idle');
  useEffect(() => { phaseRef.current = phase; }, [phase]);

  // ── The check itself ────────────────────────────────────────────────
  // Runs on every open and on every "Check again". Two independent questions,
  // asked in parallel: what is installed (IPC) and what has been released (HTTP).
  useEffect(() => {
    if (!open) return;
    if (runningRef.current) return;
    runningRef.current = true;

    setOutcome('checking');
    setPollExhausted(false);
    setErrorMsg(null);
    // A download already in flight must survive a re-check — re-reading the feed
    // says nothing about the bytes the main process is still pulling.
    setPhase(p => (p === 'downloading' || p === 'installing' ? p : 'idle'));

    (async () => {
      try {
        const api = typeof window !== 'undefined' ? window.electronAPI : undefined;
        if (!api?.isElectron) {
          setOutcome('not-desktop');
          return;
        }

        const [{ appVersion, platform: os }, release] = await Promise.all([
          getAppInfo(),
          fetchLatestRelease(),
        ]);
        setCurrent(appVersion);
        setInApp(await canAutoUpdate(os));
        setLatest(release.version);
        releasedRef.current = release.version;

        // No answer from the feed, or a build too old to say what it is: either
        // way nothing can be compared, and "up to date" would be a guess.
        if (release.status !== 'ok' || !release.version || !appVersion) {
          setOutcome('unavailable');
          return;
        }

        if (compareSemver(appVersion, release.version) >= 0) {
          setOutcome('up-to-date');
          return;
        }

        // Behind. The live config supplies only the manual landing page — the
        // decision that an update exists was made from the releases feed above,
        // never from the policy.
        const idToken = user ? await user.getIdToken().catch(() => null) : null;
        const config = await fetchAppUpdateConfig(idToken);
        setDownloadUrl(config.downloadUrl);
        setOutcome('available');
      } finally {
        runningRef.current = false;
      }
    })();
  }, [open, nonce, user]);

  // ── In-app: ask the shell to look, then poll for its answer ─────────
  // `electron-updater` is what actually delivers the bytes, and its check is a
  // couple of GitHub round trips. `getPending()` reading null is "not yet", not
  // "nothing found" — the releases feed has already established this user is
  // behind — so poll for a bounded window rather than offering a dead button.
  useEffect(() => {
    if (!open || outcome !== 'available' || !inApp) return;
    // A download in flight is not re-checked — the shell is already delivering.
    if (phaseRef.current === 'downloading' || phaseRef.current === 'installing') return;

    const updater = window.electronAPI?.updater;
    const getPending = updater?.getPending;
    if (!getPending || !updater?.download) return;

    let cancelled = false;
    let waited = 0;
    let timer: ReturnType<typeof setInterval> | null = null;

    setPhase('waiting');
    setPollExhausted(false);
    // Optional on older shells — never called without a catch, since there the
    // invoke can reject with "no handler".
    const checked = Promise.resolve(updater.check?.()).catch(() => {});

    const tick = async () => {
      // Wait for the check first: until it ends, a held release may be an old one.
      await checked;
      const pending = await getPending().catch(() => null);
      if (cancelled) return;
      if (pending) {
        if (timer) clearInterval(timer);
        const released = releasedRef.current;
        // A shell up to 2.0.0 keeps the release it first found until it restarts.
        const superseded = !!pending.version && !!released && compareSemver(pending.version, released) < 0;
        if (!superseded) setLatest(prev => pending.version ?? prev);
        setPhase(superseded ? 'relaunch' : 'ready');
        return;
      }
      waited += PENDING_POLL_INTERVAL_MS;
      if (waited < PENDING_POLL_WINDOW_MS) return;
      if (timer) clearInterval(timer);
      setPollExhausted(true);
    };

    void tick();
    timer = setInterval(tick, PENDING_POLL_INTERVAL_MS);
    return () => { cancelled = true; if (timer) clearInterval(timer); };
    // `phase` is deliberately absent — see `phaseRef`.
  }, [open, outcome, inApp, nonce]);

  // ── Updater events ──────────────────────────────────────────────────
  // Registered once, for the life of the component, and deliberately never
  // removed: `removeListeners()` is `removeAllListeners` on channels
  // `TimeTrackingContext` also uses, so cleaning up here would rip out the
  // before-install clock-out flush and lose a user's session data.
  useEffect(() => {
    const updater = window.electronAPI?.updater;
    if (!updater) return;

    updater.onProgress?.(p => {
      setPercent(p.percent);
      setTransferred(p.transferred);
      setTotal(p.total);
    });
    updater.onStatus?.(s => {
      if (s.status !== 'error') return;
      setErrorMsg(describeUpdateError(s.message).message);
      setPhase(p => (p === 'downloading' ? 'error' : p));
      setUpdateInFlight(false); // nothing is running — a reload is safe again
    });
    updater.onBeforeInstall?.(() => {
      setPhase('installing');
      setUpdateInFlight(true);
    });
  }, []);

  const recheck = useCallback(() => setNonce(n => n + 1), []);

  const startDownload = useCallback(() => {
    setErrorMsg(null);
    setPercent(0);
    setPhase('downloading');
    // Hold off `DeploymentRefresher`: a reload now would drop this dialog while
    // the main process kept downloading. Cleared again if the download errors.
    setUpdateInFlight(true);
    window.electronAPI?.updater?.download?.();
  }, []);

  const openDownload = useCallback(() => {
    // target=_blank is intercepted by the shell's setWindowOpenHandler → opens
    // in the external browser.
    window.open(downloadUrl, '_blank', 'noopener,noreferrer');
  }, [downloadUrl]);

  // An install restarts the app, so a running shift is ended for the user (the
  // shell's before-install handler clocks them out and flushes first). Say so
  // before the button, not after.
  const willEndShift = displayState !== 'clocked-out';

  // A download or install owns the dialog: closing it would leave the main
  // process pulling bytes with nothing on screen saying so.
  const locked = phase === 'downloading' || phase === 'installing';
  // The shell's own window shows the progress (1.2.0+).
  const showWindow = locked ? window.electronAPI?.updater?.showWindow : undefined;

  const heading = outcome === 'checking' ? null : HEADINGS[outcome];
  const updating = outcome === 'available' && inApp;

  return (
    <AlertDialog.Backdrop
      isOpen={open}
      onOpenChange={next => { if (!next && !locked) onOpenChange(false); }}
      isDismissable={!locked}
      isKeyboardDismissDisabled={locked}
    >
      <AlertDialog.Container size="sm">
        <AlertDialog.Dialog>
          <AlertDialog.Header>
            {heading
              ? <AlertDialog.Icon status={heading.status}><heading.icon className="size-5" /></AlertDialog.Icon>
              : <Spinner aria-label="Checking" />}
            <AlertDialog.Heading>{heading?.title ?? 'Checking for updates…'}</AlertDialog.Heading>
          </AlertDialog.Header>
          <AlertDialog.Body className="flex flex-col gap-3" aria-live="polite">
            <p>
              {outcome === 'checking' && 'Comparing your version with the latest release.'}
              {outcome === 'up-to-date' && `Bluu Backend v${current} is the latest version.`}
              {outcome === 'available' &&
                (current ? `You have v${current}. v${latest} has been released.` : `v${latest} has been released.`)}
              {outcome === 'unavailable' &&
                (current
                  ? `You have v${current}, but the list of releases couldn’t be reached. Check your connection and try again.`
                  : 'The list of releases couldn’t be reached, and this app can’t report its own version. Check your connection and try again.')}
              {outcome === 'not-desktop' &&
                'Updates are for the Bluu Backend desktop app. There’s nothing to update in a browser.'}
            </p>

            {updating && phase === 'relaunch' && (
              <p className="text-muted">
                To get it, quit Bluu Backend completely (⌘Q on a Mac), then open it again. Closing the window may not be enough.
              </p>
            )}

            {/* Waiting on the shell's own check. */}
            {updating && phase === 'waiting' && (
              <p className="text-muted">
                {pollExhausted
                  ? 'The updater hasn’t been able to reach the update server yet. Try again in a moment. Your work is not affected.'
                  : 'Preparing the download…'}
              </p>
            )}
            {updating && phase === 'ready' && willEndShift && (
              <p className="text-warning-soft-foreground">
                You’re clocked in. Installing will clock you out and restart the app. Your session is saved first.
              </p>
            )}
            {outcome === 'available' && showWindow && (
              <p className="text-muted">
                The update window shows the progress. Bluu Backend will restart by itself when it’s ready.
              </p>
            )}
            {updating && phase === 'downloading' && !showWindow && (
              <UpdateProgress percent={percent} transferred={transferred} total={total} />
            )}
            {outcome === 'available' && phase === 'installing' && !showWindow && (
              <p className="text-muted">Saving your session and restarting into the new version…</p>
            )}
            {outcome === 'available' && phase === 'error' && (
              <p role="alert" className="text-danger-soft-foreground">
                {errorMsg ?? 'The download failed. You can try again.'}
              </p>
            )}
            {/* A Windows shell older than 1.0.0 has no updater. A hand reinstall
                is the only path, and the last one it will need. */}
            {outcome === 'available' && !inApp && (
              <p className="text-muted">
                Download the installer and run it. You can keep working until then. Quit the app before installing.
              </p>
            )}
          </AlertDialog.Body>
          <AlertDialog.Footer>
            {!locked && <Button variant="tertiary" onPress={() => onOpenChange(false)}>Close</Button>}
            {(outcome === 'up-to-date' || outcome === 'unavailable' || (updating && phase === 'waiting' && pollExhausted)) && (
              <Button variant="secondary" onPress={recheck}><RefreshCw />Check again</Button>
            )}
            {updating && phase === 'ready' && (
              <Button onPress={startDownload}><Download />Download and install</Button>
            )}
            {updating && phase === 'error' && (
              <Button onPress={startDownload}><RefreshCw />Try again</Button>
            )}
            {outcome === 'available' && !inApp && (
              <Button onPress={openDownload}><Download />Download installer</Button>
            )}
            {showWindow && <Button onPress={() => showWindow()}>Show update window</Button>}
          </AlertDialog.Footer>
        </AlertDialog.Dialog>
      </AlertDialog.Container>
    </AlertDialog.Backdrop>
  );
}
