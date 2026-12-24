'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useAuth } from '@/components/AuthProvider';
import type { ActivityMethod, TimerDisplayState, LocalSessionBuffer, SessionEvent } from '@/types/firestore';
import {
  initBuffer,
  appendEvent,
  getBuffer,
  getLastSessionId,
  clearBuffer,
  parseBuffer,
  pruneOldSessions,
} from '@/lib/localBuffer';
import { useUserData } from '@/hooks/useUserData';
import { getAppInfo } from '@/lib/appVersion';
import { markScreenshotBugFixed } from '@/lib/markScreenshotBugFixed';
import { idleThresholdSeconds, normalizeIdleInputMode, type IdleInputMode } from '@/lib/timeTrackingSettings';
import { breakBlockAt, breakBlockMessage, nextBreakBlockBoundary, type BreakBlockWindow } from '@/lib/shiftBreakPolicy';
import { buildTimerWidgetPayload, pushTimerWidgetState, hideTimerWidget } from '@/lib/timerWidget';
import type { TimeTrackingContextType, TimeTrackingSink, TimerAnchor } from './types';
import { BREAK_DURATION_SECONDS, computeBreakAllowance, sameAnchor } from './clock';
import { summariseInputWindow, type InputWindowSummary } from '@/lib/inputQuality';
import { computeFingerprint } from '@/lib/screenFingerprint';
import { decodeScreens, uploadCapture } from '@/lib/screenshotUpload';
import { UNVERIFIED_GAP_MS, AWAKE_VERIFIED_META } from '@/lib/unverifiedSpans';
import * as Sentry from '@sentry/nextjs';
import { stampSessionReload, consumeSessionReloadStamp } from '@/lib/sessionReloadStamp';

const HEARTBEAT_INTERVAL_MS   = 15 * 60 * 1000; // 15 minutes — working state only
// 20 min — a working gap larger than this implies the process was suspended.
// The SAME constant the server applies at commit (excludeUnverifiedSpans), so the
// live timer and the ledger agree on what a gap is.
const SLEEP_GAP_THRESHOLD_MS  = UNVERIFIED_GAP_MS;
// Bounds on the screenshot chain. Each capture's callback is what schedules the
// next one, so a single await that never settles used to end screenshots for
// the rest of the session (until the next state change re-armed the effect).
const CAPTURE_TIMEOUT_MS      = 30_000;          // native desktopCapturer call
const CAPTURE_DEADLINE_MS     = 3 * 60 * 1000;   // the whole capture → upload, backstop over per-request timeouts
const IDLE_CHECK_INTERVAL_MS  = 30_000;          // poll for idle every 30s
const IDLE_RESUME_CHECK_MS    = 5_000;           // poll for resume every 5s
const LOCK_CONFIRM_IDLE_SECONDS = 60;            // a `lock` is only "user walked away" if they were active just before it
const SAMPLE_GAP_TOLERANCE_MS = 60_000;          // native sampler ticks every 5s — a hole this big means the process was stopped
const SCREENSHOT_WINDOW_MS    = 15 * 60 * 1000;
const STALE_THRESHOLD_MS      = 15 * 60 * 1000; // 15 minutes — beyond this, don't resume
const BREAK_POLICY_REFRESH_MS = 15 * 60 * 1000; // re-read shift no-break windows while a session runs
const RESUME_STATUS_TRIES     = 3;              // status reads before a replacement copy resumes from its log alone
const RESUME_STATUS_RETRY_MS  = 3_000;
const RESUME_STATUS_BACKGROUND_MS = 30_000;

/**
 * Seconds since the last input that COUNTS for this user's idle policy.
 *
 * Backwards compatible by construction — every path that cannot honour the
 * policy degrades to the OS's combined counter, i.e. the original `any`
 * behaviour, and never to "no idle detection":
 *   • `any` mode                         → combined counter (unchanged path)
 *   • build without `getInputIdleTimes`  → combined (Electron < v0.15.0)
 *   • IPC rejects / returns malformed    → combined (a throw here would fail
 *     every idle poll, and a user who can never go idle is the worst outcome)
 *   • per-type field null (platform can't split input) → that reply's `any`
 */
async function readIdleSeconds(
  api: NonNullable<Window['electronAPI']>['timeTracking'],
  mode: IdleInputMode,
): Promise<number> {
  if (mode !== 'any' && typeof api.getInputIdleTimes === 'function') {
    try {
      const times = await api.getInputIdleTimes();
      const perType = times?.[mode];
      if (typeof perType === 'number' && Number.isFinite(perType)) return perType;
      if (typeof times?.any === 'number' && Number.isFinite(times.any)) return times.any;
    } catch (err) {
      console.warn('[TimeTracking] Per-input idle read failed; using combined idle:', err);
    }
  }
  return api.getIdleTime();
}

class TimeoutError extends Error {}

/**
 * Settle within `ms` or reject. Does not cancel the underlying work — it only
 * guarantees the caller moves on, which is what keeps the screenshot chain alive.
 */
export function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new TimeoutError(`${label} timed out after ${ms}ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Compute activity % for a screenshot window by comparing working vs idle
 * seconds parsed from the session event log. parseBuffer accumulates totals
 * up to a given moment, so the window's totals are the difference between
 * snapshots at windowEnd and windowStart.
 */
function calcActivityPercent(
  events: SessionEvent[],
  windowStart: number,
  windowEnd: number,
): number {
  const eventsToEnd = events.filter(e => e.timestamp <= windowEnd);
  const eventsToStart = events.filter(e => e.timestamp <= windowStart);
  const totalsAtEnd = parseBuffer(eventsToEnd, windowEnd);
  const totalsAtStart = parseBuffer(eventsToStart, windowStart);

  const working = Math.max(0, totalsAtEnd.workingSeconds - totalsAtStart.workingSeconds);
  const idle = Math.max(0, totalsAtEnd.idleSeconds - totalsAtStart.idleSeconds);
  const denominator = working + idle;
  if (denominator === 0) return 100;
  return Math.round((working / denominator) * 100);
}

/**
 * Did the machine stay awake for the whole span? The native sampler ticks every
 * 5s in the main process, so a dense run of samples across the span proves the
 * machine was running; a hole means it was suspended.
 *
 * Deliberately conservative — returns `false` whenever it cannot prove
 * wakefulness (no sampler on older builds, samples aged out of the 45-min
 * retention, IPC failure), which preserves the legacy sleep-gap behaviour.
 */
async function wasAwakeDuring(fromMs: number, toMs: number): Promise<boolean> {
  const api = typeof window !== 'undefined' ? window.electronAPI?.timeTracking : undefined;
  if (!api?.getActivitySince) return false;
  try {
    const sampleTimes = (await api.getActivitySince(fromMs))
      .map(s => s.sampleMs)
      .sort((a, b) => a - b);
    if (sampleTimes.length === 0) return false;
    // Samples must cover the span end to end, with no hole big enough to hide a suspend.
    if (sampleTimes[0] - fromMs > SAMPLE_GAP_TOLERANCE_MS) return false;
    if (toMs - sampleTimes[sampleTimes.length - 1] > SAMPLE_GAP_TOLERANCE_MS) return false;
    for (let i = 1; i < sampleTimes.length; i++) {
      if (sampleTimes[i] - sampleTimes[i - 1] > SAMPLE_GAP_TOLERANCE_MS) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/** The tracked state at a given moment, per the session event log. */
function stateAtMs(events: SessionEvent[], ms: number): TimerDisplayState {
  let state: TimerDisplayState = 'clocked-out';
  for (const e of events) {
    if (e.timestamp > ms) break;
    switch (e.type) {
      case 'clock-in':
      case 'resume':
      case 'idle-end':
      case 'break-end':  state = 'working';     break;
      case 'idle-start': state = 'idle';        break;
      case 'break-start': state = 'on-break';   break;
      case 'pause':      state = 'paused';      break;
      case 'clock-out':  state = 'clocked-out'; break;
      // 'activity' / 'screenshot' are markers — they don't change state
    }
  }
  return state;
}

/**
 * Preferred method — compute activity % from powerMonitor idle-time samples
 * (native, per-minute granularity). Buckets the window into 1-minute slots and
 * marks each slot active if any OS-level input occurred in it.
 *
 * **Scored by the user's idle input mode**, the same input that keeps them out
 * of idle: under `keyboard`, a minute with only mouse movement is inactive —
 * otherwise a mouse mover would score 100% while the idle check ignores it.
 * Samples carry per-input idle from v0.17.0; an older build's samples (or a
 * platform that cannot split input) fall back to the combined counter.
 *
 * Only minutes the user was actually expected to be working count toward the
 * denominator — idle/break/pause minutes are excluded, mirroring the event-log
 * method's `working / (working + idle)`. Without this a long break or idle
 * stretch inside the window mathematically caps the result far below reality.
 *
 * Returns `null` when the sample buffer can't answer for this window (the main
 * process restarted, or the window predates the 45-min sample retention).
 * `null` — never 0 — is what lets callers fall back to the event-log method;
 * returning 0 here would report a fully active user as completely inactive.
 */
type ActivitySample = { sampleMs: number; idleSeconds: number; keyboardIdle?: number | null; mouseIdle?: number | null };

function sampleIdleSeconds(sample: ActivitySample, mode: IdleInputMode): number {
  const perType = mode === 'keyboard' ? sample.keyboardIdle : mode === 'mouse' ? sample.mouseIdle : null;
  return typeof perType === 'number' && Number.isFinite(perType) ? perType : sample.idleSeconds;
}

function calcActivityPercentFromSamples(
  samples: ActivitySample[],
  windowStart: number,
  windowEnd: number,
  events: SessionEvent[] = [],
  mode: IdleInputMode = 'any',
): number | null {
  if (samples.length === 0) return null;

  // Samples are retained for a rolling window in the main process, so they may
  // not reach back to windowStart. Score only the span they actually cover.
  const earliestSampleMs = Math.min(...samples.map(s => s.sampleMs));
  const effectiveStart = Math.max(windowStart, earliestSampleMs);
  if (windowEnd - effectiveStart < 60_000) return null; // too short to score

  const slotCount = Math.ceil((windowEnd - effectiveStart) / 60_000);
  const workingSlots = new Set<number>();
  for (let slot = 0; slot < slotCount; slot++) {
    const slotMidMs = effectiveStart + slot * 60_000 + 30_000;
    if (events.length === 0 || stateAtMs(events, slotMidMs) === 'working') {
      workingSlots.add(slot);
    }
  }
  if (workingSlots.size === 0) return null; // nothing to score — let the fallback decide

  const activeSlots = new Set<number>();
  for (const sample of samples) {
    const lastActiveMs = sample.sampleMs - sampleIdleSeconds(sample, mode) * 1000;
    if (lastActiveMs >= effectiveStart && lastActiveMs < windowEnd) {
      const slot = Math.floor((lastActiveMs - effectiveStart) / 60_000);
      if (workingSlots.has(slot)) activeSlots.add(slot);
    }
  }
  return Math.round((activeSlots.size / workingSlots.size) * 100);
}

/**
 * The tracking ENGINE (final-redesign.md §8.3, REDESIGN.md §2): every rule,
 * timer, ref and effect of time tracking, unchanged from the former
 * TimeTrackingProvider body. It renders nothing. It is mounted by the page
 * (`TimeTrackingProvider` in ./view.tsx) or by the service host
 * (./hostService.tsx), never both at once: the shell's broker decides which.
 *
 * Window-local side effects (notices, the timesheet cache, the
 * `bluu:clocked-out` event) go through `sink`, so a view in another window can
 * apply them where they belong. The timer-widget push stays HERE: this is the
 * only scope holding its derivation inputs (time-tracking.md §7).
 *
 * `enabled: false` makes it inert: it behaves as if nobody were signed in, but
 * keeps `isHydrating` true, since "not decided yet" must not read as "clocked
 * out". `resumeSessionId` is the session a copy that just died was running; it
 * is resumed whatever the heartbeat's age, and still only from a local buffer.
 */
export function useTimeTrackingEngine(
  sink: TimeTrackingSink,
  { enabled = true, resumeSessionId = null }: { enabled?: boolean; resumeSessionId?: string | null } = {},
): TimeTrackingContextType {
  // Read through a ref so no callback depends on the sink's identity.
  const sinkRef = useRef(sink);
  useEffect(() => { sinkRef.current = sink; }, [sink]);

  const { user: signedInUser } = useAuth();
  const user = enabled ? signedInUser : null;
  const { userData } = useUserData();

  const [displayState, setDisplayState]                 = useState<TimerDisplayState>('clocked-out');
  const [sessionId, setSessionId]                       = useState<string | null>(null);
  const [entryStartTime, setEntryStartTime]             = useState<number | null>(null);
  const [breakStartTime, setBreakStartTime]             = useState<number | null>(null);
  const [elapsedSeconds, setElapsedSeconds]             = useState(0);
  const [breakRemainingSeconds, setBreakRemainingSeconds] = useState<number | null>(null);
  const [breakUsedSeconds, setBreakUsedSeconds]         = useState(0);
  const [breakAllowanceSeconds, setBreakAllowanceSeconds] = useState(BREAK_DURATION_SECONDS);
  const [isLoading, setIsLoading]                       = useState(false);
  const [isHydrating, setIsHydrating]                   = useState(true);
  const [enableScreenshots, setEnableScreenshots]       = useState(false);
  const [breakBlockWindows, setBreakBlockWindows]       = useState<BreakBlockWindow[]>([]);
  const [breakBlock, setBreakBlock]                     = useState<BreakBlockWindow | null>(null);

  // Cumulative working seconds across the session (restored from buffer on crash recovery)
  const sessionBaseSecondsRef = useRef(0);
  // Cumulative break seconds used this session (restored from buffer on crash recovery)
  const breakUsedSecondsRef = useRef(0);
  // The session's clock-in (the log's own `clock-in` timestamp), which the break
  // allowance counts from. Not `sessionStartMsRef`: that is null after a reload.
  const clockInMsRef = useRef<number | null>(null);

  // Refs that mirror volatile state — used inside interval callbacks
  const displayStateRef  = useRef(displayState);
  const sessionIdRef     = useRef(sessionId);
  const entryStartTimeRef = useRef(entryStartTime);

  useEffect(() => { displayStateRef.current = displayState; }, [displayState]);
  useEffect(() => { sessionIdRef.current = sessionId; }, [sessionId]);
  useEffect(() => { entryStartTimeRef.current = entryStartTime; }, [entryStartTime]);

  const heartbeatRef         = useRef<ReturnType<typeof setInterval> | null>(null);
  const idleCheckRef         = useRef<ReturnType<typeof setInterval> | null>(null);
  const tickRef              = useRef<ReturnType<typeof setInterval> | null>(null);
  const screenshotTimeoutRef          = useRef<ReturnType<typeof setTimeout> | null>(null);
  const consecutiveScreenshotFailsRef = useRef(0);
  // TEMPORARY (see CLAUDE.md): guards the one-time stale-TCC reset to once per session.
  const tccResetAttemptedRef          = useRef(false);
  const isTransitioningRef            = useRef(false);
  const hasHydratedRef       = useRef(false);
  const sessionStartMsRef    = useRef<number | null>(null);
  const prevScreenshotMsRef  = useRef<number | null>(null);

  const apiCall = useCallback(async (path: string, method: 'GET' | 'POST' = 'POST', body?: object) => {
    const idToken = await user?.getIdToken();
    if (!idToken) throw new Error('Not authenticated');
    const res = await fetch(`/api/time-tracking/${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${idToken}` },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || `API error: ${res.status}`);
    }
    return res.json();
  }, [user]);

  /**
   * Tell the server which state the session moved to — DELIBERATELY NOT AWAITED.
   *
   * `active_sessions.currentState` is presence bookkeeping for the admin Active
   * Users view. It is NOT the source of truth for a session: the event log in
   * the local buffer is, and it is uploaded wholesale at clock-out.
   *
   * RULE — a transition must never be gated on this call. Every transition used
   * to run `await Promise.all([appendEvent(...), apiCall('transition', ...)])`
   * and only then apply its state setters. A transient failure of the network
   * half rejected the Promise.all while the event had already landed in the log,
   * so the setters were skipped and the renderer went on ticking as `working`
   * against a log that said `idle`. That desync:
   *   1. double-counted elapsed time (the pre-idle segment was credited to
   *      `sessionBaseSecondsRef` AND still accruing via a stale `entryStartTime`),
   *      which in turn inflated `computeBreakAllowance` past the 8h boundary; and
   *   2. killed the recovery — the idle-resume poll and the unlock handler both
   *      only run while `displayState === 'idle'`, so nothing was left to write
   *      the matching `idle-end`. A spurious idle that should self-correct in
   *      5s (IDLE_RESUME_CHECK_MS) instead ran until the next clock-out, banking
   *      real work as idle and scoring those screenshots 0% activity.
   *
   * Apply local state first, then call this. Failures are reported, not thrown.
   *
   * A failed sync is REPLAYED, not dropped. The heartbeat never touches
   * `currentState`, so a lost `break-end` used to leave the admin view showing
   * the user on break until their next transition — possibly the rest of the
   * shift. Only the latest transition is kept: the route just sets the state,
   * so a newer transition supersedes an unsynced older one. Replay happens on
   * the `online` event and on the next heartbeat tick.
   */
  const pendingTransitionRef = useRef<string | null>(null);

  const syncTransition = useCallback((transition: string, isRetry = false) => {
    pendingTransitionRef.current = null;
    apiCall('transition', 'POST', { transition }).catch(err => {
      // A newer transition was issued while this one was in flight — it owns
      // the pending slot now; replaying this one would regress the state.
      if (pendingTransitionRef.current === null) pendingTransitionRef.current = transition;
      console.error(`[TimeTracking] Transition '${transition}' failed to sync:`, err);
      // Telemetry is half the point: these failures were previously silent, which
      // is how ~43h of mislabelled time accumulated across the fleet unnoticed.
      Sentry.captureException(err, {
        level: 'warning',
        tags: {
          area: 'time-tracking',
          reason: 'transition-sync-failed',
          online: String(typeof navigator === 'undefined' || navigator.onLine),
          retry: String(isRetry),
        },
        extra: { transition },
      });
    });
  }, [apiCall]);

  const flushPendingTransition = useCallback(() => {
    const pending = pendingTransitionRef.current;
    if (pending) syncTransition(pending, true);
  }, [syncTransition]);

  useEffect(() => {
    window.addEventListener('online', flushPendingTransition);
    return () => window.removeEventListener('online', flushPendingTransition);
  }, [flushPendingTransition]);

  /**
   * Retroactively exclude a span the machine was asleep: inject pause/resume
   * around it and rebase the running totals so the sleep isn't counted as work.
   */
  const patchSleepGap = useCallback(async (sid: string, pauseAtMs: number, resumeAtMs: number) => {
    // Tag the pair so the rollup does not have to infer it from the timestamp
    // offset — `findSyntheticPauses` treats this tag as authoritative and only
    // falls back to the heuristic for logs written before it existed.
    await appendEvent(sid, { type: 'pause', timestamp: pauseAtMs, meta: { trigger: 'sleep-gap' } });
    await appendEvent(sid, { type: 'resume', timestamp: resumeAtMs, meta: { trigger: 'sleep-gap' } });
    const patchedBuf = await getBuffer(sid);
    if (!patchedBuf) return;
    const totals = parseBuffer(patchedBuf.events);
    sessionBaseSecondsRef.current = totals.workingSeconds;
    breakUsedSecondsRef.current   = totals.breakSeconds;
    // Update the ref immediately so the next tick uses the correct base;
    // setEntryStartTime keeps React state consistent and restarts the tick.
    entryStartTimeRef.current = resumeAtMs;
    setEntryStartTime(resumeAtMs);
    setElapsedSeconds(totals.workingSeconds);
  }, []);

  /**
   * Has the session been "working" across a span the app was not running for?
   * If so, exclude it now — before anything else lands in the log.
   *
   * Used to live only inside the 15-min heartbeat. That left the hole this was
   * written for: the machine sleeps without the renderer hearing `suspend`, the
   * user wakes it and clocks out within the minute, the heartbeat never runs, and
   * hours of sleep commit as working. It now also runs at every point the
   * process can be seen coming back or the session ending — focus/visibility,
   * resume/unlock, each screenshot, and both clock-out paths.
   *
   * The gap alone is a guess (a stalled timer on an awake machine looks the
   * same), so it is confirmed against the native sampler first. A proven-awake
   * gap is KEPT and the evidence written into the log as an `awakeVerified`
   * marker — the server applies the same gap rule at commit
   * (`excludeUnverifiedSpans`) and honours that marker rather than re-trimming.
   *
   * Serialised: focus, a screenshot and the heartbeat can all fire on wake, and
   * two concurrent checks would read the same gap and patch it twice.
   */
  const sleepGapCheckRef = useRef<Promise<void> | null>(null);

  const checkSleepGap = useCallback((sid: string | null): Promise<void> => {
    if (!sid) return Promise.resolve();
    if (sleepGapCheckRef.current) return sleepGapCheckRef.current;

    const run = (async () => {
      try {
        if (displayStateRef.current !== 'working' || isTransitioningRef.current) return;
        const buf = await getBuffer(sid);
        if (!buf || buf.events.length === 0) return;
        const lastEvent = buf.events.at(-1)!;
        const now = Date.now();
        const inWorkingSegment = !['pause', 'idle-start', 'break-start', 'clock-out'].includes(lastEvent.type);
        if (now - lastEvent.timestamp <= SLEEP_GAP_THRESHOLD_MS || !inWorkingSegment) return;

        if (await wasAwakeDuring(lastEvent.timestamp, now)) {
          await appendEvent(sid, { type: 'activity', timestamp: now, meta: { [AWAKE_VERIFIED_META]: true } });
          return;
        }
        // Re-check after the awaits: a transition may have moved us out of working.
        if (displayStateRef.current !== 'working' || isTransitioningRef.current) return;
        await patchSleepGap(sid, lastEvent.timestamp + 1000, now);
        Sentry.captureMessage('Time tracking sleep gap excluded', {
          level: 'info',
          tags: { area: 'time-tracking', reason: 'sleep-gap-patched' },
          extra: { gapMs: now - lastEvent.timestamp },
        });
      } catch (err) {
        console.error('[TimeTracking] Sleep-gap check failed:', err);
      }
    })();

    sleepGapCheckRef.current = run;
    return run.finally(() => { sleepGapCheckRef.current = null; });
  }, [patchSleepGap]);

  /**
   * Watchdog for §3c: the renderer and the event log must agree on the current
   * state. If they ever drift, THE LOG WINS — it is what the timesheet, the
   * activity score and payroll are built from.
   *
   * The fingerprint is exact and cheap to test: the heartbeat only appends
   * `activity` while `displayState === 'working'`, so a renderer claiming
   * `working` over a log whose last state event is an unclosed
   * `idle-start`/`break-start`/`pause` is, by definition, desynced. That state
   * used to be unrecoverable — the idle-resume poll and the unlock handler both
   * only run while `displayState === 'idle'`, so nothing was left to close the
   * span and it ran to the next clock-out.
   *
   * Healing moves the RENDERER to the log's state — it does not write a closing
   * event. Writing one would assert that the user resumed at this instant, which
   * is precisely what we do not know; the OS does. Landing in `idle` hands the
   * question to the resume poll, which reads `readIdleSeconds()` within
   * IDLE_RESUME_CHECK_MS and returns to working on the first real input, closing
   * the span at a timestamp we can actually justify.
   *
   * Totals are rebased from the log as of the boundary that opened the stranded
   * state, the same way hydration and `patchSleepGap` do — which is what clears
   * the double-counted elapsed time and the inflated break allowance.
   *
   * Nothing should reach this now. If Sentry says otherwise, some transition
   * path is still gated on something it should not be.
   */
  const reconcileLogState = useCallback(async (sid: string) => {
    if (displayStateRef.current !== 'working') return;
    try {
      const buf = await getBuffer(sid);
      if (!buf || buf.events.length === 0) return;

      const now = Date.now();
      const logState = stateAtMs(buf.events, now);
      if (logState === 'working' || logState === 'clocked-out') return;

      // The event that opened the stranded state. `stateAtMs` is non-working, so
      // the most recent state-changing event is necessarily that opener.
      const opener = [...buf.events].reverse().find(e =>
        e.type === 'idle-start' || e.type === 'break-start' || e.type === 'pause');
      if (!opener) return;
      const boundaryMs = opener.timestamp;

      // Closing at the boundary — not at `now` — is what excludes the stranded
      // span from working time instead of banking it.
      const totals = parseBuffer(buf.events, boundaryMs);
      sessionBaseSecondsRef.current = totals.workingSeconds;
      breakUsedSecondsRef.current   = totals.breakSeconds;
      entryStartTimeRef.current     = null;
      displayStateRef.current       = logState;
      setEntryStartTime(null);
      // Only 'on-break' needs an anchor; the tick's break branch is inert without
      // one, which would freeze the countdown mid-break.
      setBreakStartTime(logState === 'on-break' ? boundaryMs : null);
      setElapsedSeconds(totals.workingSeconds);
      setBreakUsedSeconds(totals.breakSeconds);
      setBreakAllowanceSeconds(computeBreakAllowance(clockInMsRef.current, now));
      setDisplayState(logState);

      console.warn(`[TimeTracking] Repaired desync: log said '${logState}', renderer said 'working'`);
      Sentry.captureMessage('Time tracking state desync repaired', {
        level: 'warning',
        tags: { area: 'time-tracking', reason: 'log-renderer-desync' },
        extra: { logState, openedBy: opener.meta?.trigger ?? 'unknown', strandedForMs: now - boundaryMs },
      });
    } catch (err) {
      console.error('[TimeTracking] Desync reconciliation failed:', err);
    }
  }, []);

  // ─── Session retention: prune old flushed sessions once per app load ─
  const hasPrunedRef = useRef(false);
  useEffect(() => {
    if (!user || hasPrunedRef.current) return;
    hasPrunedRef.current = true;
    const timezone = userData?.timezone || 'UTC';
    pruneOldSessions(timezone).catch(() => {});
  }, [user, userData?.timezone]);

  // ─── Startup: hydrate from server + handle pending buffers ──────────
  useEffect(() => {
    if (!user || hasHydratedRef.current) return;
    hasHydratedRef.current = true;
    setIsHydrating(true);

    (async () => {
      try {
        // Replacing a copy that died mid-session: a network blip must not turn
        // into "clocked out", so retry, then resume from the log regardless.
        const readStatus = async () => {
          for (let attempt = 1; ; attempt++) {
            try {
              return await apiCall('status', 'GET');
            } catch (err) {
              if (!resumeSessionId) throw err;
              if (attempt >= RESUME_STATUS_TRIES) return null;
              await new Promise(resolve => setTimeout(resolve, RESUME_STATUS_RETRY_MS));
            }
          }
        };
        const [status, lastSessionId] = await Promise.all([readStatus(), getLastSessionId()]);
        const data = status ?? {
          session: { sessionId: resumeSessionId, userClockOut: false, lastUpdated: 0, currentState: null },
        };
        if (!status) {
          // Only the screenshot setting is missing; pick it up when we can.
          const readSetting = () => {
            if (!hasHydratedRef.current) return; // signed out
            apiCall('status', 'GET')
              .then(late => setEnableScreenshots(late.enableScreenshots ?? false))
              .catch(() => { setTimeout(readSetting, RESUME_STATUS_BACKGROUND_MS); });
          };
          setTimeout(readSetting, RESUME_STATUS_BACKGROUND_MS);
        }

        setEnableScreenshots(data.enableScreenshots ?? false);

        if (data.session && !data.session.userClockOut) {
          const lastUpdatedMs = new Date(data.session.lastUpdated).getTime();
          const isFresh = Date.now() - lastUpdatedMs < STALE_THRESHOLD_MS;

          // Case B is only for a session whose event log THIS device holds.
          // IndexedDB is per device and per origin, so a fresh server session
          // with no local buffer is being recorded somewhere else — another
          // machine, or another copy of the app (a dev build on localhost).
          // Adopting it here recorded nothing: appendEvent no-ops without a
          // buffer, so the clock restarted at 0 on every reload, Today stayed
          // empty, Clock Out skipped /stop, and this copy's heartbeats kept the
          // server doc fresh, so the next reload adopted it again. Never
          // initBuffer it either: two logs under one sessionId means the first
          // to commit wins and the real log is refused as `already-committed`.
          const sid = data.session.sessionId;
          // A page reload is not a crash: `pagehide` stamped this session, so
          // resume it whatever `lastUpdated` says (breaks/idle/pause send no
          // heartbeat, and the heartbeat period equals STALE_THRESHOLD_MS).
          const isReplacement = sid === resumeSessionId;
          const resumable = consumeSessionReloadStamp(sid) || isFresh || isReplacement;
          const buf = resumable ? await getBuffer(sid) : null;
          // The dead copy may never have told the server its last transition,
          // so a replacement takes its state from the log. A log that already
          // ends in clock-out is a finished session: commit it below instead.
          const logState = isReplacement && buf ? stateAtMs(buf.events, Date.now()) : null;

          if (resumable && !buf) {
            // Leave this device clocked out. Clocking in here takes the
            // startTracking `alreadyActive` path, which reserves the other
            // session in the ledger (§3b) for its own device to fill in.
            sinkRef.current.notice({ kind: 'info', title: 'You are clocked in on another device. Clocking in here will end that session.' });
          } else if (resumable && buf && logState !== 'clocked-out') {
            // Case B: active session within 15 min — transparent resume
            setSessionId(sid);

            // Reconstruct elapsed from the local buffer
            const totals = parseBuffer(buf.events);
            sessionBaseSecondsRef.current = totals.workingSeconds;
            breakUsedSecondsRef.current = totals.breakSeconds;
            clockInMsRef.current = buf.startTime;
            setBreakUsedSeconds(totals.breakSeconds);
            setBreakAllowanceSeconds(computeBreakAllowance(buf.startTime, Date.now()));

            const state = logState ?? data.session.currentState;
            if (state === 'working' || state === 'idle') {
              setEntryStartTime(Date.now());
              setDisplayState(state);
            } else if (state === 'on-break') {
              setBreakStartTime(Date.now());
              setDisplayState('on-break');
            } else if (state === 'paused') {
              setDisplayState('paused');
            }
            return; // Done — session resumed
          }
          // Case C: stale session (> 15 min), or a fresh one recorded elsewhere —
          // fall through to buffer reconciliation
        }

        // Case A (no/closed active session), Case C (stale) or a session held
        // by another device: don't resume.
        // Reconcile any orphaned local buffer by uploading it. We AWAIT this so
        // the Clock In button stays disabled (isHydrating) until reconciliation
        // finishes — otherwise an impatient click could start a second session
        // that races with this upload and orphans the old buffer.
        if (lastSessionId) {
          const buf = await getBuffer(lastSessionId);
          if (buf) {
            const action = await silentLogUpload(buf);
            if (action === 'committed' || action === 'log-merged') {
              sinkRef.current.notice({ kind: 'info', title: 'Your previous session was saved when the app closed. Clock in to continue.' });
            }
          }
        }
      } catch (err) {
        console.error('[TimeTracking] Hydration failed:', err);
      } finally {
        setIsHydrating(false);
      }
    })();
  }, [user, apiCall]); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * Upload a local buffer; clear it unless the server discarded it.
   * Returns the server action ('committed' | 'log-merged' | 'discarded') or
   * null on failure, so callers can react (e.g. notify the user a session was
   * saved, or know the buffer was orphaned and left in place).
   */
  const silentLogUpload = useCallback(async (buf: LocalSessionBuffer): Promise<string | null> => {
    try {
      const res = await apiCall('upload-log', 'POST', { buffer: buf });
      if (res.action !== 'discarded') {
        await clearBuffer(buf.sessionId);
      }
      return res.action ?? null;
    } catch (err) {
      console.error('[TimeTracking] Silent log upload failed:', err);
      return null;
    }
  }, [apiCall]);

  /**
   * Soft clock-out: append a real clock-out event to the local buffer, mark the
   * server session userClockOut, and drop the timer to 'clocked-out'.
   *
   * Used by every path that ends a session without an explicit Clock Out press:
   * app close, pre-update install, and a displaced (multiple-session) logout.
   * The local buffer is left in IndexedDB and uploaded on the next startup.
   */
  const runClockOutFlush = useCallback(async () => {
    if (displayStateRef.current === 'clocked-out') return;

    const sid = sessionIdRef.current;
    try {
      // Append a clock-out event to the local buffer so it is self-describing:
      // its open segment closes at this timestamp instead of being left open.
      // This guarantees the session never renders as "live" (extending to now)
      // on the next startup, even if the server-side reconciliation below fails
      // or the buffer is later orphaned by a race.
      if (sid) {
        // A machine woken just to quit the app must not commit its sleep as work.
        await checkSleepGap(sid);
        await appendEvent(sid, { type: 'clock-out', timestamp: Date.now() }).catch(() => {});
      }

      const idToken = await user?.getIdToken();
      if (idToken) {
        // Mark active_sessions.userClockOut = true so startup knows not to resume.
        // sessionId scopes the write: active_sessions is keyed by uid, so a
        // displaced device must not clock out a session the new device now owns.
        await fetch('/api/time-tracking/clock-out', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${idToken}` },
          body: JSON.stringify({ sessionId: sid }),
        });
        // Local buffer is preserved in IndexedDB — uploaded on next startup
      }
    } catch (err) {
      console.error('[TimeTracking] Clock-out flush failed:', err);
    } finally {
      // Drop the timer regardless: the session is over on this client either way,
      // and the buffer already carries the clock-out event.
      displayStateRef.current = 'clocked-out';
      setDisplayState('clocked-out');
      setSessionId(null);
      setEntryStartTime(null);
      setBreakStartTime(null);
      setBreakRemainingSeconds(null);
      if (user) sinkRef.current.timesheetChanged(user.uid);
    }
  }, [user, checkSleepGap]);

  // Quit, displacement and a sign-out in a page can all ask at once.
  const flushInFlightRef = useRef<Promise<void> | null>(null);
  const clockOutAndFlush = useCallback((): Promise<void> => {
    flushInFlightRef.current ??= runClockOutFlush().finally(() => { flushInFlightRef.current = null; });
    return flushInFlightRef.current;
  }, [runClockOutFlush]);

  // Reset on logout
  useEffect(() => {
    if (!user) {
      hasHydratedRef.current = false;
      setIsHydrating(!enabled);
      setDisplayState('clocked-out');
      setSessionId(null);
      setEntryStartTime(null);
      setBreakStartTime(null);
      setElapsedSeconds(0);
      setBreakRemainingSeconds(null);
      setBreakUsedSeconds(0);
      setBreakAllowanceSeconds(BREAK_DURATION_SECONDS);
      setEnableScreenshots(false);
      sessionBaseSecondsRef.current = 0;
      breakUsedSecondsRef.current = 0;
      sessionStartMsRef.current = null;
      clockInMsRef.current = null;
      prevScreenshotMsRef.current = null;
    }
  }, [user, enabled]);

  // ─── Remember the session across a page reload ──────────────────────
  // See lib/sessionReloadStamp.ts. Whatever tears the page down mid-shift, the
  // next hydration must resume this session rather than judge it by heartbeat age.
  useEffect(() => {
    const onPageHide = () => {
      const sid = sessionIdRef.current;
      if (sid && displayStateRef.current !== 'clocked-out') stampSessionReload(sid);
    };
    window.addEventListener('pagehide', onPageHide);
    return () => window.removeEventListener('pagehide', onPageHide);
  }, []);

  // ─── App-close / pre-update handler (Electron) ──────────────────────
  useEffect(() => {
    const electronAPI = typeof window !== 'undefined' ? window.electronAPI : undefined;
    if (!electronAPI?.onAppClosing) return;

    // On app close, the main process holds the quit until we ack (or a hard
    // timeout elapses). Always signal completion so the quit isn't delayed the
    // full timeout, even if the flush throws.
    electronAPI.onAppClosing(async () => {
      try {
        await clockOutAndFlush();
      } finally {
        electronAPI.app?.closingFlushed?.();
      }
    });

    // Before auto-update installs, flush data then signal ready
    electronAPI.updater?.onBeforeInstall?.call(electronAPI.updater, async () => {
      await clockOutAndFlush();
      electronAPI.updater.readyToInstall?.();
    });

    return () => {
      electronAPI.removeAppClosingListeners();
    };
  }, [clockOutAndFlush]);

  // ─── Shift-edge break policy (§3g) ──────────────────────────────────
  // Read over HTTP, not compiled in or denormalised, so an admin flipping the
  // org setting reaches a renderer that has been open for weeks (rule 9c).
  // Fetched at session start and refreshed on an interval rather than on the
  // Break press, so starting a break is never gated on the network. A failed
  // fetch keeps the last known windows; none known means unrestricted.
  const sessionActive = displayState !== 'clocked-out' && !!sessionId;
  useEffect(() => {
    if (!sessionActive) {
      setBreakBlockWindows([]);
      return;
    }
    let cancelled = false;
    const load = () => {
      apiCall('break-policy', 'GET')
        .then((data: { windows?: BreakBlockWindow[] }) => {
          if (!cancelled) setBreakBlockWindows(Array.isArray(data.windows) ? data.windows : []);
        })
        .catch(err => console.warn('[TimeTracking] Break policy fetch failed:', err));
    };
    load();
    const id = setInterval(load, BREAK_POLICY_REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [sessionActive, sessionId, apiCall]);

  // State that flips exactly at each window edge, independent of the 1 Hz tick.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const evaluate = () => {
      const now = Date.now();
      setBreakBlock(breakBlockAt(breakBlockWindows, now));
      const next = nextBreakBlockBoundary(breakBlockWindows, now);
      // setTimeout's ceiling is ~24.8 days; windows only span ~a day anyway.
      if (next !== null) timer = setTimeout(evaluate, Math.min(next - now + 50, 2 ** 31 - 1));
    };
    evaluate();
    return () => { if (timer) clearTimeout(timer); };
  }, [breakBlockWindows]);

  // ─── Heartbeat (working state only) ─────────────────────────────────
  useEffect(() => {
    if (heartbeatRef.current) {
      clearInterval(heartbeatRef.current);
      heartbeatRef.current = null;
    }

    if (displayState === 'working') {
      heartbeatRef.current = setInterval(async () => {
        const sid = sessionIdRef.current;
        if (!sid) return;

        // Sleep gap detection — safety net for a suspend that never reached the
        // renderer (the power-event handler stamps `idle-start` at the exact
        // suspend instant when it does). Confirmed against the native sampler
        // before anything is excluded; see checkSleepGap.
        await checkSleepGap(sid);
        const now = Date.now();

        // Appending `activity` is precisely the act that would strand a desynced
        // session, so check agreement immediately before doing it. This is the
        // only watchdog coverage users with `enableIdleTimeout: false` get — the
        // idle poll does not run for them at all.
        await reconcileLogState(sid);

        appendEvent(sid, { type: 'activity', timestamp: now }).catch(() => {});
        apiCall('heartbeat', 'POST').catch(err => {
          console.error('[TimeTracking] Heartbeat failed:', err);
        });
        // Backstop for a drop the `online` event never reported (flaky Wi-Fi
        // where navigator.onLine stayed true).
        flushPendingTransition();
      }, HEARTBEAT_INTERVAL_MS);
    }

    return () => {
      if (heartbeatRef.current) {
        clearInterval(heartbeatRef.current);
        heartbeatRef.current = null;
      }
    };
  }, [displayState, apiCall, checkSleepGap, reconcileLogState, flushPendingTransition]);

  // ─── Idle Detection ──────────────────────────────────────────────────
  const enableIdleTimeout = userData?.enableIdleTimeout ?? true;
  // Per-user, resolved org → group → user and written onto the user doc by
  // timeTrackingSettingsService, so it arrives on the live snapshot — an admin
  // change reaches a running session without a reload.
  const idleThreshold = idleThresholdSeconds(userData?.idleTimeoutMinutes);
  // Which input counts as activity (keyboard, mouse, or either) — same
  // resolution path, so it also changes live.
  const idleInputMode = normalizeIdleInputMode(userData?.idleInputMode);
  // Input-quality monitoring (rhythm, modifier-only input, unchanged screens).
  // Pushed into the main process, which only collects while it is on; read at
  // each screenshot below. Display only — never feeds idle or worked time.
  const inputMonitoring = userData?.inputMonitoring === true;
  const idleInputModeRef = useRef(idleInputMode);
  const inputMonitoringRef = useRef(inputMonitoring);
  useEffect(() => { idleInputModeRef.current = idleInputMode; }, [idleInputMode]);
  useEffect(() => {
    inputMonitoringRef.current = inputMonitoring;
    window.electronAPI?.timeTracking?.setInputMonitoring?.(inputMonitoring).catch(() => {});
  }, [inputMonitoring]);

  useEffect(() => {
    if (idleCheckRef.current) {
      clearInterval(idleCheckRef.current);
      idleCheckRef.current = null;
    }

    const electronAPI = typeof window !== 'undefined' ? window.electronAPI : undefined;
    if (!electronAPI?.timeTracking) return;

    // Idle tracking switched off while the user is sitting in idle would strand
    // them there — the resume poll below is the only thing that returns from
    // 'idle', and it is about to not exist. Return them to working first.
    if (!enableIdleTimeout) {
      if (displayState === 'idle') {
        const sid = sessionIdRef.current;
        if (sid) {
          const now = Date.now();
          appendEvent(sid, { type: 'idle-end', timestamp: now, meta: { trigger: 'idle-tracking-disabled' } })
            .then(() => {
              entryStartTimeRef.current = now;
              displayStateRef.current = 'working';
              setEntryStartTime(now);
              setDisplayState('working');
              syncTransition('resume');
            })
            .catch(err => console.error('[TimeTracking] Idle exit on disable failed:', err));
        }
      }
      return;
    }

    if (displayState === 'working') {
      idleCheckRef.current = setInterval(async () => {
        if (isTransitioningRef.current) return;
        if (displayStateRef.current !== 'working') return;
        try {
          // Cheap local read; bounds a desync at one poll interval rather than
          // the 15-min heartbeat. The log is authoritative — if it says we are
          // not working, stop counting as if we were.
          const sid = sessionIdRef.current;
          if (sid) await reconcileLogState(sid);
          if (displayStateRef.current !== 'working') return;

          const idleTime = await readIdleSeconds(electronAPI.timeTracking, idleInputMode);
          if (idleTime >= idleThreshold) {
            isTransitioningRef.current = true;
            try {
              const sid = sessionIdRef.current;
              if (!sid) return;

              const now = Date.now();
              const startTime = entryStartTimeRef.current;
              const segmentSeconds = startTime ? Math.floor((now - startTime) / 1000) : 0;

              // The log is written first and the renderer follows it in lockstep.
              // If appendEvent throws we fall through having changed nothing, so
              // log and display still agree (both 'working') — the safe failure.
              await appendEvent(sid, { type: 'idle-start', timestamp: now, meta: { trigger: 'poll' } });
              sessionBaseSecondsRef.current += segmentSeconds;
              // Refs eagerly, ahead of the React commit: isTransitioningRef is
              // released the moment this block exits, so the power-event handler
              // must not see a stale 'working'.
              entryStartTimeRef.current = null;
              displayStateRef.current = 'idle';
              setEntryStartTime(null);
              setDisplayState('idle');
              syncTransition('idle');
            } finally {
              isTransitioningRef.current = false;
            }
          }
        } catch (err) {
          console.error('[TimeTracking] Idle check failed:', err);
          isTransitioningRef.current = false;
        }
      }, IDLE_CHECK_INTERVAL_MS);

    } else if (displayState === 'idle') {
      idleCheckRef.current = setInterval(async () => {
        if (isTransitioningRef.current) return;
        if (displayStateRef.current !== 'idle') return;
        try {
          const idleTime = await readIdleSeconds(electronAPI.timeTracking, idleInputMode);
          if (idleTime < idleThreshold) {
            isTransitioningRef.current = true;
            try {
              const sid = sessionIdRef.current;
              if (!sid) return;

              const now = Date.now();
              await appendEvent(sid, { type: 'idle-end', timestamp: now, meta: { trigger: 'poll' } });
              entryStartTimeRef.current = now;
              displayStateRef.current = 'working';
              setEntryStartTime(now);
              setDisplayState('working');
              syncTransition('resume');
            } finally {
              isTransitioningRef.current = false;
            }
          }
        } catch (err) {
          console.error('[TimeTracking] Idle resume check failed:', err);
          isTransitioningRef.current = false;
        }
      }, IDLE_RESUME_CHECK_MS);
    }

    return () => {
      if (idleCheckRef.current) {
        clearInterval(idleCheckRef.current);
        idleCheckRef.current = null;
      }
    };
  }, [displayState, enableIdleTimeout, idleThreshold, idleInputMode, syncTransition, reconcileLogState]);

  // ─── Native power/lock events (Electron) ─────────────────────────────
  // Native suspend/resume/lock/unlock carry exact timestamps, so they beat both
  // the 30s idle poll and the heartbeat's gap guess. Feature-detected: no-ops on
  // older Electron builds that don't forward power events.
  useEffect(() => {
    const electronAPI = typeof window !== 'undefined' ? window.electronAPI : undefined;
    if (!electronAPI?.power?.onEvent) return;
    if (!enableIdleTimeout) return;

    /**
     * working → idle, crediting the segment worked up to `atMs`.
     *
     * `trigger` is recorded on the event because the three producers of
     * `idle-start` carry very different confidence: the 30s poll has the user's
     * full idle timeout of measured silence behind it, `suspend` is certain, and `lock` is only a
     * heuristic (LOCK_CONFIRM_IDLE_SECONDS). Collapsing them into one
     * indistinguishable event is what made the false-idle reports impossible to
     * attribute — see documentation/time-tracking.md.
     */
    const goIdle = async (atMs: number, trigger: 'suspend' | 'lock', replayed: boolean) => {
      const sid = sessionIdRef.current;
      if (!sid) return;
      const startTime = entryStartTimeRef.current;
      // Negative only for an event the shell held while this copy was starting:
      // hydration banked time up to now, and the event says to stop earlier.
      const sinceStart = startTime ? Math.floor((atMs - startTime) / 1000) : 0;
      const segmentSeconds = replayed ? sinceStart : Math.max(0, sinceStart);
      // Log first, then the renderer — never gate the state change on the network.
      // On the `suspend` path the request is issued as the OS tears down
      // networking, so it fails routinely; awaiting it used to strand the session
      // as "working" against a log that said "idle".
      await appendEvent(sid, { type: 'idle-start', timestamp: atMs, meta: { trigger } });
      sessionBaseSecondsRef.current = Math.max(0, sessionBaseSecondsRef.current + segmentSeconds);
      entryStartTimeRef.current = null;
      displayStateRef.current = 'idle';
      setEntryStartTime(null);
      setDisplayState('idle');
      syncTransition('idle');
    };

    electronAPI.power.onEvent(async ({ event, at, replayed = false }) => {
      const atMs = at ?? Date.now();
      try {
        if (event === 'suspend') {
          // The machine is stopping — no work can happen past this instant, so
          // stamping idle-start at `atMs` brackets the sleep exactly. That is
          // what makes the heartbeat's gap guess unnecessary on this path.
          if (isTransitioningRef.current || displayStateRef.current !== 'working') return;
          isTransitioningRef.current = true;
          try { await goIdle(atMs, 'suspend', replayed); } finally { isTransitioningRef.current = false; }
          return;
        }

        if (event === 'lock') {
          // A lock only means "walked away" if the user was active right up to
          // it. macOS also fires lock-screen when the screensaver kicks in —
          // which by definition only happens after an inactivity timeout, so it
          // says nothing new about presence. Trusting it blindly marks a user
          // reading on-screen idle at their screensaver timeout (often 5 min)
          // instead of their configured idle threshold. Let the idle poll judge those.
          if (isTransitioningRef.current || displayStateRef.current !== 'working') return;
          const idleTime = await readIdleSeconds(electronAPI.timeTracking, idleInputMode);
          if (idleTime >= LOCK_CONFIRM_IDLE_SECONDS) return;
          if (isTransitioningRef.current || displayStateRef.current !== 'working') return;
          isTransitioningRef.current = true;
          try { await goIdle(atMs, 'lock', replayed); } finally { isTransitioningRef.current = false; }
          return;
        }

        // 'resume' | 'unlock' ────────────────────────────────────────────
        // Still 'working' on wake means the matching suspend never reached us —
        // the sleep is sitting in the log as work. Exclude it now rather than
        // waiting for a heartbeat the user may clock out before.
        if (displayStateRef.current === 'working') {
          await checkSleepGap(sessionIdRef.current);
          return;
        }
        // Come back instantly instead of waiting up to IDLE_RESUME_CHECK_MS.
        // Must be a check, not an assumption: after a resume the OS idle counter
        // can still read high, in which case the poll handles it.
        if (isTransitioningRef.current || displayStateRef.current !== 'idle') return;
        const idleTime = await readIdleSeconds(electronAPI.timeTracking, idleInputMode);
        if (idleTime >= idleThreshold) return;
        if (isTransitioningRef.current || displayStateRef.current !== 'idle') return;

        isTransitioningRef.current = true;
        try {
          const activeSid = sessionIdRef.current;
          if (!activeSid) return;
          const now = Date.now();
          await appendEvent(activeSid, { type: 'idle-end', timestamp: now, meta: { trigger: event } });
          entryStartTimeRef.current = now;
          displayStateRef.current = 'working';
          setEntryStartTime(now);
          setDisplayState('working');
          syncTransition('resume');
        } finally {
          isTransitioningRef.current = false;
        }
      } catch (err) {
        console.error('[TimeTracking] Power-event handling failed:', err);
      }
    });

    return () => {
      electronAPI.power?.removeEventListener();
    };
  }, [enableIdleTimeout, idleThreshold, idleInputMode, syncTransition, checkSleepGap]);

  // ─── Timer Tick (1s) ─────────────────────────────────────────────────
  useEffect(() => {
    if (tickRef.current) {
      clearInterval(tickRef.current);
      tickRef.current = null;
    }

    if (displayState === 'clocked-out' || displayState === 'paused') {
      if (displayState === 'clocked-out') { setElapsedSeconds(0); setBreakUsedSeconds(0); }
      setBreakRemainingSeconds(null);
      return;
    }

    if (displayState === 'on-break' && breakStartTime) {
      // Fixed at the break's start, so the widget can count it down from one
      // anchor. A break running at the 8h mark ends on the allowance it began
      // with; the next one can start straight away.
      const allowance = computeBreakAllowance(clockInMsRef.current, breakStartTime);
      const allowanceAtStart = allowance - breakUsedSecondsRef.current;
      const tick = () => {
        const elapsed = Math.floor((Date.now() - breakStartTime) / 1000);
        const remaining = Math.max(0, allowanceAtStart - elapsed);
        setBreakRemainingSeconds(remaining);
        setBreakUsedSeconds(breakUsedSecondsRef.current + elapsed);
        setBreakAllowanceSeconds(allowance);

        if (remaining <= 0) {
          const sid = sessionIdRef.current;
          const now = Date.now();
          if (sid) {
            // Accumulate the break time before auto-ending
            breakUsedSecondsRef.current += Math.floor((now - breakStartTime) / 1000);
            // Auto-end break → transition back to working
            appendEvent(sid, { type: 'break-end', timestamp: now, meta: { trigger: 'allowance-exhausted' } })
              .catch(err => console.error('[TimeTracking] Break auto-end failed:', err));
            syncTransition('break-end');
          }
          entryStartTimeRef.current = now;
          displayStateRef.current = 'working';
          setBreakStartTime(null);
          setBreakRemainingSeconds(null);
          setEntryStartTime(now);
          setDisplayState('working');
        }
      };
      tick();
      tickRef.current = setInterval(tick, 1000);
      return;
    }

    if ((displayState === 'working' || displayState === 'idle') && entryStartTime) {
      const tick = () => {
        if (displayStateRef.current === 'working') {
          const startTime = entryStartTimeRef.current;
          if (startTime) {
            const currentSegment = Math.floor((Date.now() - startTime) / 1000);
            const totalWorking = sessionBaseSecondsRef.current + currentSegment;
            setElapsedSeconds(totalWorking);
          }
        } else {
          setElapsedSeconds(sessionBaseSecondsRef.current);
        }
        setBreakAllowanceSeconds(computeBreakAllowance(clockInMsRef.current, Date.now()));
        setBreakUsedSeconds(breakUsedSecondsRef.current);
      };
      tick();
      tickRef.current = setInterval(tick, 1000);
    }

    return () => {
      if (tickRef.current) {
        clearInterval(tickRef.current);
        tickRef.current = null;
      }
    };
  }, [displayState, entryStartTime, breakStartTime, syncTransition]);

  // ─── Timer widget (macOS tray title / Windows docked HUD) ───────────
  // Pushes the inputs the display is DERIVED from — a base and the instant that
  // base was true — never a per-second value. The shell re-runs the identical
  // arithmetic each second, so the widget and the page cannot drift apart, and
  // the renderer spends one IPC per transition rather than one per second.
  // Hidden entirely when clocked out, or when the user switches it off in
  // Settings → App Settings. See src/lib/timerWidget.ts.
  const timerWidgetEnabled = userData?.timerWidgetEnabled !== false;

  // The anchor views derive their own clock from (final-redesign.md §8.2): the
  // same inputs as the widget push, captured at the same commit, so a view's
  // clock and the widget agree by construction. Set only on transitions.
  const [anchor, setAnchor] = useState<TimerAnchor | null>(null);

  useEffect(() => {
    const inputs = {
      displayState,
      workedBaseSeconds: sessionBaseSecondsRef.current,
      entryStartTime,
      breakStartTime,
      // Mirrors `allowanceAtStart` in the break branch of the tick above: both
      // read the same refs at the same commit, so the countdown the widget
      // shows is the one the page shows.
      breakRemainingAtStartSeconds: Math.max(
        0,
        computeBreakAllowance(clockInMsRef.current, breakStartTime ?? Date.now()) - breakUsedSecondsRef.current,
      ),
    };
    const payload = buildTimerWidgetPayload({ enabled: true, ...inputs });
    // Disabled in App Settings → the hidden payload, exactly what
    // buildTimerWidgetPayload returns for `enabled: false`.
    pushTimerWidgetState(timerWidgetEnabled ? payload : { visible: false });
    // Keep the previous object when nothing changed (e.g. a widget-setting
    // toggle), so context consumers do not re-render for nothing.
    const next = toAnchor(payload, sessionBaseSecondsRef.current, breakUsedSecondsRef.current, clockInMsRef.current);
    setAnchor(prev => (sameAnchor(prev, next) ? prev : next));
  }, [timerWidgetEnabled, displayState, entryStartTime, breakStartTime]);

  // A widget outliving its provider would tick on forever against a session that
  // no longer exists, so tear it down on unmount as well as on clock-out.
  useEffect(() => {
    return () => { hideTimerWidget(); };
  }, []);

  // ─── Display self-heal on focus / visibility ────────────────────────
  // The 1s tick is throttled or frozen while the main thread is blocked (e.g.
  // a heavy page load) or the window is backgrounded, so the on-screen timer
  // can appear stuck. Elapsed time is always derived from entryStartTime +
  // Date.now(), so recomputing on focus/visibility snaps the display back to
  // the true wall-clock value immediately instead of waiting for the next tick.
  // Coming back into view is also when a sleep that never fired `suspend` first
  // becomes visible to us, so check for the gap before snapping the display.
  useEffect(() => {
    const recompute = async (e: Event) => {
      // `focus` is trusted as it stands: in the service host it means "the
      // person came back to the app", and that window is never visible itself.
      if (e.type === 'visibilitychange' && document.visibilityState !== 'visible') return;
      await checkSleepGap(sessionIdRef.current);
      const state = displayStateRef.current;
      if (state === 'working' && entryStartTimeRef.current) {
        const segment = Math.floor((Date.now() - entryStartTimeRef.current) / 1000);
        const total = sessionBaseSecondsRef.current + segment;
        setElapsedSeconds(total);
        setBreakAllowanceSeconds(computeBreakAllowance(clockInMsRef.current, Date.now()));
      } else if (state === 'idle' || state === 'paused') {
        setElapsedSeconds(sessionBaseSecondsRef.current);
      }
    };
    document.addEventListener('visibilitychange', recompute);
    window.addEventListener('focus', recompute);
    return () => {
      document.removeEventListener('visibilitychange', recompute);
      window.removeEventListener('focus', recompute);
    };
  }, [checkSleepGap]);

  // ─── Power Save Blocker (Electron) ──────────────────────────────────
  useEffect(() => {
    const electronAPI = typeof window !== 'undefined' ? window.electronAPI : undefined;
    if (!electronAPI?.timeTracking?.setPowerSaveBlocker) return;

    const shouldBlock = displayState !== 'clocked-out' && displayState !== 'paused';
    electronAPI.timeTracking.setPowerSaveBlocker(shouldBlock).catch(() => {});

    return () => {
      electronAPI.timeTracking.setPowerSaveBlocker!(false).catch(() => {});
    };
  }, [displayState]);

  // ─── Screenshot Scheduling ───────────────────────────────────────────
  useEffect(() => {
    if (screenshotTimeoutRef.current) {
      clearTimeout(screenshotTimeoutRef.current);
      screenshotTimeoutRef.current = null;
    }

    const electronAPI = typeof window !== 'undefined' ? window.electronAPI : undefined;
    if (!electronAPI?.timeTracking?.captureScreenshot) return;
    if (!enableScreenshots || displayState !== 'working') return;

    const scheduleNextCapture = (overrideDelayMs?: number) => {
      const delay = overrideDelayMs ?? Math.floor(Math.random() * SCREENSHOT_WINDOW_MS);
      screenshotTimeoutRef.current = setTimeout(async () => {
        if (displayStateRef.current !== 'working') return;

        // A capture scheduled before a sleep fires the moment the machine wakes —
        // often the very first thing to run. Exclude the sleep before this
        // capture's marker lands in the log as fresh evidence of a running app.
        await checkSleepGap(sessionIdRef.current);
        if (displayStateRef.current !== 'working') return;

        let failed = false;
        let failureMessage = '';
        let failureContext = '';

        try {
          // Every await below is bounded: this callback is the only thing that
          // schedules the next capture, so one that never settles would end
          // screenshots for the rest of the session.
          const result = await withTimeout(electronAPI.timeTracking.captureScreenshot(), CAPTURE_TIMEOUT_MS, 'captureScreenshot')
            .catch(err => {
              if (err instanceof TimeoutError) return null;
              throw err;
            });
          if (result === null) {
            // A hung capture is not a permission problem — kept apart from
            // 'capture-failed' so it neither fires the TCC reset nor tells the
            // user to go change OS settings.
            failed = true;
            failureMessage = 'Screen capture did not respond';
            failureContext = 'screenshot:capture-timeout';
          } else if (result.success && result.screens && result.screens.length > 0) {
            consecutiveScreenshotFailsRef.current = 0;
            const idToken = await withTimeout(user?.getIdToken() ?? Promise.resolve(undefined), CAPTURE_TIMEOUT_MS, 'getIdToken');
            if (idToken) {
              const windowEnd = Date.now();
              const windowStart = prevScreenshotMsRef.current ?? sessionStartMsRef.current ?? windowEnd;

              let activityPercent: number | null = null;
              let activityMethod: ActivityMethod | null = null;
              const sid = sessionIdRef.current;

              // The event log serves both methods: it supplies the sample
              // method's denominator (which minutes were working) and drives the
              // fallback outright.
              let events: SessionEvent[] = [];
              if (sid) {
                try {
                  events = (await getBuffer(sid))?.events ?? [];
                } catch {
                  // Non-critical — proceed without event data
                }
              }

              // Preferred: native per-minute powerMonitor samples (finer than the
              // 15-min idle threshold). Falls back to the event-log method on
              // older Electron builds that don't expose getActivitySince, and
              // whenever the sample buffer can't cover the window.
              if (electronAPI.timeTracking.getActivitySince) {
                try {
                  const samples = await withTimeout(electronAPI.timeTracking.getActivitySince(windowStart), CAPTURE_TIMEOUT_MS, 'getActivitySince');
                  activityPercent = calcActivityPercentFromSamples(samples, windowStart, windowEnd, events, idleInputModeRef.current);
                  if (activityPercent !== null) activityMethod = 'samples';
                } catch {
                  // Non-critical — fall through to the event-log method
                }
              }
              if (activityPercent === null && events.length > 0) {
                activityPercent = calcActivityPercent(events, windowStart, windowEnd);
                activityMethod = 'eventlog';
              }

              // Integrity signals, only with input monitoring on. Each is
              // best-effort: a failure drops that signal, never the capture.
              let input: InputWindowSummary | null = null;
              let fingerprints: string[] | null = null;
              if (inputMonitoringRef.current) {
                try {
                  const raw = await withTimeout(
                    electronAPI.timeTracking.getInputEvents?.(windowStart) ?? Promise.resolve(undefined),
                    CAPTURE_TIMEOUT_MS,
                    'getInputEvents',
                  );
                  input = summariseInputWindow(raw, windowStart, windowEnd, ms =>
                    events.length === 0 || stateAtMs(events, ms) === 'working',
                  );
                } catch {
                  // Older build or IPC failure — no input summary this window
                }
              }
              const blobs = await decodeScreens(result.screens);
              if (inputMonitoringRef.current) {
                const fps = await Promise.all(blobs.map(computeFingerprint));
                fingerprints = fps.every((f): f is string => f !== null) ? fps : null;
              }

              // Each request inside carries its own timeout; this is the backstop.
              await withTimeout(uploadCapture(idToken, result.screens, blobs, {
                activityPercent,
                activityMethod,
                windowStartMs: windowStart,
                windowEndMs: windowEnd,
                fingerprints,
                input,
              }), CAPTURE_DEADLINE_MS, 'uploadCapture');
              prevScreenshotMsRef.current = windowEnd;
              if (sid) {
                appendEvent(sid, { type: 'screenshot', timestamp: Date.now() }).catch(() => {});
              }
              // Notify user via desktop toast (if enabled in preferences)
              if (userData?.notificationPreferences?.screenshotNotifications !== false) {
                electronAPI.notifications?.show({
                  title: 'Bluu Backend',
                  body: 'Screenshot Captured',
                  playSound: false,
                }).catch(() => {});
              }
            }
          } else {
            failed = true;
            failureMessage = result.error ?? 'Screenshot capture failed — check screen recording permissions.';
            failureContext = 'screenshot:capture-failed';
          }
        } catch (err) {
          failed = true;
          failureMessage = err instanceof Error ? err.message : String(err);
          failureContext = 'screenshot:capture-upload-failed';
        }

        if (failed) {
          const failCount = ++consecutiveScreenshotFailsRef.current;
          console.error(`[TimeTracking] Screenshot failed (attempt ${failCount}/3):`, failureMessage);

          // TEMPORARY (see CLAUDE.md): repair a stale macOS Screen Recording
          // grant left by pre-signing builds. Fire on the FIRST capture failure
          // (not a network failure) so the reset lands before the user is nudged
          // to "enable it in settings" — enabling a stale record does nothing;
          // only the reset makes the next prompt actually stick. Gated to
          // existing users (screenshotBugFixed falsy) so new/healthy installs
          // never re-prompt, and to once per session.
          //
          // Persisting screenshotBugFixed is what makes it once EVER: the ref is
          // only per-session and the flag stays falsy on its own, so without the
          // write every launch would wipe the grant the user just gave and macOS
          // would re-prompt on every start. Set it as soon as the reset fires,
          // not on success — a reset that didn't take won't take on a retry
          // either; that user goes to Settings → App Settings, which bypasses
          // this flag. Feature-detected — no-op on older builds.
          if (
            failureContext === 'screenshot:capture-failed' &&
            !userData?.screenshotBugFixed &&
            !tccResetAttemptedRef.current
          ) {
            tccResetAttemptedRef.current = true;
            electronAPI.permissions?.resetScreenCapture?.().catch(() => {});
            // Not awaited — nothing may stand between a failure and the retry below.
            user?.getIdToken().then(markScreenshotBugFixed).catch(() => {});
          }

          if (failCount < 3) {
            // Transient failure — retry in 30s without notifying the user
            scheduleNextCapture(30_000);
            return;
          }
          // 3 consecutive failures — notify and reset the counter. The message
          // depends on the cause: a capture failure (empty screens) is a screen-
          // recording permission problem the user must fix in OS settings, but
          // an upload failure is a network issue — telling that user to change
          // OS settings would send them chasing the wrong fix.
          consecutiveScreenshotFailsRef.current = 0;
          electronAPI.notifications?.show({
            title: 'Bluu Backend',
            body: failureContext === 'screenshot:capture-failed'
              ? 'Screenshot Failed. Please enable this in your OS settings ASAP.'
              : failureContext === 'screenshot:capture-timeout'
                ? 'Screenshot Failed. Please restart the app if this keeps happening.'
                : 'Screenshot Failed. Network Issues.',
            playSound: false,
          }).catch(() => {});
        }

        scheduleNextCapture();
      }, delay);
    };

    scheduleNextCapture();

    return () => {
      if (screenshotTimeoutRef.current) {
        clearTimeout(screenshotTimeoutRef.current);
        screenshotTimeoutRef.current = null;
      }
    };
  }, [displayState, enableScreenshots, user, checkSleepGap]);

  // ─── Actions ──────────────────────────────────────────────────────────

  const startTracking = useCallback(async () => {
    // Block while hydration is still reconciling a previous session's buffer —
    // starting now would race that upload and orphan the old buffer (it would
    // then render forever as a phantom "live" session in Today's Timesheet).
    if (isLoading || isHydrating || displayState !== 'clocked-out') return;
    setIsLoading(true);
    try {
      // Report the installed desktop version/platform so the backend has a live
      // view of who is on which build (feature-detected; nulls in a browser).
      const { appVersion, platform } = await getAppInfo();
      const startBody = { appVersion, platform };
      const data = await apiCall('start', 'POST', startBody);

      if (data.alreadyActive) {
        // An active session already exists (a previous run on this machine, or
        // another device). Reconcile it before starting fresh: if we hold the
        // local buffer for it, commit that buffer (writes time_entries AND
        // deletes the active_sessions doc) rather than discarding — discarding
        // would lose the worked time and leave the buffer orphaned. Only discard
        // when there is genuinely no local buffer (session started elsewhere).
        const existingBuf = await getBuffer(data.sessionId);
        if (existingBuf) {
          await silentLogUpload(existingBuf);
        } else {
          await apiCall('discard', 'POST');
        }

        let fresh = await apiCall('start', 'POST', startBody);
        if (fresh.alreadyActive) {
          // Reconciliation didn't clear the server session (e.g. upload was
          // discarded due to a mismatch) — force a discard so we can start.
          await apiCall('discard', 'POST');
          fresh = await apiCall('start', 'POST', startBody);
        }

        await initBuffer(fresh.sessionId, user!.uid, fresh.startTime);
        sessionBaseSecondsRef.current = 0;
        breakUsedSecondsRef.current = 0;
        sessionStartMsRef.current = Date.now();
        clockInMsRef.current = fresh.startTime;
        prevScreenshotMsRef.current = null;
        setBreakAllowanceSeconds(BREAK_DURATION_SECONDS);
        setSessionId(fresh.sessionId);
        setEntryStartTime(Date.now());
        setDisplayState('working');
        if (user) sinkRef.current.timesheetChanged(user.uid);
        return;
      }

      await initBuffer(data.sessionId, user!.uid, data.startTime);
      sessionBaseSecondsRef.current = 0;
      breakUsedSecondsRef.current = 0;
      sessionStartMsRef.current = Date.now();
      clockInMsRef.current = data.startTime;
      prevScreenshotMsRef.current = null;
      setBreakAllowanceSeconds(BREAK_DURATION_SECONDS);
      setSessionId(data.sessionId);
      setEntryStartTime(Date.now());
      setDisplayState('working');
      if (user) sinkRef.current.timesheetChanged(user.uid);
    } catch (err) {
      console.error('[TimeTracking] Start failed:', err);
    } finally {
      setIsLoading(false);
    }
  }, [isLoading, isHydrating, displayState, apiCall, user, silentLogUpload]);

  const stopTracking = useCallback(async () => {
    if (isLoading || displayState === 'clocked-out') return;
    const sid = sessionId;
    if (!sid) return;
    setIsLoading(true);
    try {
      // The reported case: woke the machine, clocked out within the minute, and
      // the heartbeat that would have caught the sleep never ran.
      await checkSleepGap(sid);
      await appendEvent(sid, { type: 'clock-out', timestamp: Date.now() });
      const buf = await getBuffer(sid);
      if (buf) {
        await apiCall('stop', 'POST', { buffer: buf });
        await clearBuffer(sid);
      }
      setDisplayState('clocked-out');
      setSessionId(null);
      setEntryStartTime(null);
      setBreakStartTime(null);
      setBreakRemainingSeconds(null);
      setBreakAllowanceSeconds(BREAK_DURATION_SECONDS);
      sessionBaseSecondsRef.current = 0;
      breakUsedSecondsRef.current = 0;
      sessionStartMsRef.current = null;
      clockInMsRef.current = null;
      prevScreenshotMsRef.current = null;
      if (user) sinkRef.current.timesheetChanged(user.uid);
      // Let the update prompt re-surface on a manual clock-out (see UpdateAvailableBanner).
      sinkRef.current.clockedOut();
    } catch (err) {
      console.error('[TimeTracking] Stop failed:', err);
    } finally {
      setIsLoading(false);
    }
  }, [isLoading, displayState, sessionId, apiCall, user, checkSleepGap]);

  const pauseTracking = useCallback(async () => {
    if (isLoading || (displayState !== 'working' && displayState !== 'idle')) return;
    const sid = sessionId;
    if (!sid) return;
    setIsLoading(true);
    try {
      // Stop the tick immediately so no further updates race with state changes
      if (tickRef.current) { clearInterval(tickRef.current); tickRef.current = null; }
      const now = Date.now();
      // `trigger` distinguishes a real user pause from the synthetic sleep-gap
      // pair patchSleepGap injects — the rollup counts only the former as an
      // interruption to focus.
      await appendEvent(sid, { type: 'pause', timestamp: now, meta: { trigger: 'user' } });
      // Accumulate current working segment before pausing
      if (displayState === 'working' && entryStartTime) {
        const segmentSeconds = Math.floor((now - entryStartTime) / 1000);
        sessionBaseSecondsRef.current += segmentSeconds;
      }
      setElapsedSeconds(sessionBaseSecondsRef.current);
      entryStartTimeRef.current = null;
      displayStateRef.current = 'paused';
      setEntryStartTime(null);
      setDisplayState('paused');
      syncTransition('pause');
    } catch (err) {
      console.error('[TimeTracking] Pause failed:', err);
    } finally {
      setIsLoading(false);
    }
  }, [isLoading, displayState, sessionId, entryStartTime, syncTransition]);

  const resumeFromPause = useCallback(async () => {
    if (isLoading || displayState !== 'paused') return;
    const sid = sessionId;
    if (!sid) return;
    setIsLoading(true);
    try {
      const now = Date.now();
      await appendEvent(sid, { type: 'resume', timestamp: now, meta: { trigger: 'user' } });
      entryStartTimeRef.current = now;
      displayStateRef.current = 'working';
      setEntryStartTime(now);
      setDisplayState('working');
      syncTransition('resume-from-pause');
    } catch (err) {
      console.error('[TimeTracking] Resume from pause failed:', err);
    } finally {
      setIsLoading(false);
    }
  }, [isLoading, displayState, sessionId, syncTransition]);

  const startBreak = useCallback(async () => {
    if (isLoading || displayState !== 'working') return;
    const sid = sessionId;
    if (!sid) return;
    // Block break if the full allowance for the current period has been used
    if (breakUsedSecondsRef.current >= computeBreakAllowance(clockInMsRef.current, Date.now())) return;
    // First/last hour of a scheduled shift. Evaluated against windows already
    // fetched, so this check never waits on the network (§3c).
    const block = breakBlockAt(breakBlockWindows, Date.now());
    if (block) {
      const { title, detail } = breakBlockMessage(block, userData?.timezone);
      sinkRef.current.notice({ kind: 'error', title, description: detail });
      return;
    }
    setIsLoading(true);
    try {
      // Stop the tick immediately so no further updates race with state changes
      if (tickRef.current) { clearInterval(tickRef.current); tickRef.current = null; }
      const now = Date.now();
      await appendEvent(sid, { type: 'break-start', timestamp: now });
      // Accumulate current working segment
      if (entryStartTime) {
        const segmentSeconds = Math.floor((now - entryStartTime) / 1000);
        sessionBaseSecondsRef.current += segmentSeconds;
      }
      setElapsedSeconds(sessionBaseSecondsRef.current);
      entryStartTimeRef.current = null;
      displayStateRef.current = 'on-break';
      setEntryStartTime(null);
      // The SAME `now` the event carries. This used to be a second Date.now()
      // taken after the network round-trip, so the on-screen break clock started
      // late and under-counted the break by the request latency.
      setBreakStartTime(now);
      setDisplayState('on-break');
      syncTransition('break-start');
    } catch (err) {
      console.error('[TimeTracking] Break start failed:', err);
    } finally {
      setIsLoading(false);
    }
  }, [isLoading, displayState, sessionId, entryStartTime, syncTransition, breakBlockWindows, userData?.timezone]);

  const endBreak = useCallback(async () => {
    if (isLoading || displayState !== 'on-break') return;
    const sid = sessionId;
    if (!sid) return;
    setIsLoading(true);
    try {
      const now = Date.now();
      await appendEvent(sid, { type: 'break-end', timestamp: now, meta: { trigger: 'user' } });
      if (breakStartTime) {
        breakUsedSecondsRef.current += Math.floor((now - breakStartTime) / 1000);
      }
      entryStartTimeRef.current = now;
      displayStateRef.current = 'working';
      setBreakStartTime(null);
      setBreakRemainingSeconds(null);
      setEntryStartTime(now);
      setDisplayState('working');
      syncTransition('break-end');
    } catch (err) {
      console.error('[TimeTracking] Break end failed:', err);
    } finally {
      setIsLoading(false);
    }
  }, [isLoading, displayState, sessionId, breakStartTime, syncTransition]);

  return useMemo(() => ({
    displayState,
    sessionId,
    elapsedSeconds,
    anchor,
    breakRemainingSeconds,
    breakUsedSeconds,
    breakAllowanceSeconds,
    breakBlock,
    startTracking,
    stopTracking,
    pauseTracking,
    resumeFromPause,
    startBreak,
    endBreak,
    clockOutAndFlush,
    isLoading,
    isHydrating: !enabled || isHydrating,
  }), [
    displayState, sessionId, elapsedSeconds, anchor, breakRemainingSeconds,
    breakUsedSeconds, breakAllowanceSeconds, breakBlock, startTracking, stopTracking,
    pauseTracking, resumeFromPause, startBreak, endBreak, clockOutAndFlush,
    isLoading, isHydrating, enabled,
  ]);
}

/** The widget payload, as a view's anchor (null when clocked out). */
function toAnchor(
  p: ReturnType<typeof buildTimerWidgetPayload>,
  workedBaseSeconds: number,
  breakUsedBaseSeconds: number,
  clockInMs: number | null,
): TimerAnchor | null {
  if (!p.visible || !p.state || !p.mode || p.baseSeconds === undefined) return null;
  return {
    state: p.state,
    mode: p.mode,
    baseSeconds: p.baseSeconds,
    anchorMs: p.anchorMs ?? null,
    workedBaseSeconds,
    breakUsedBaseSeconds,
    clockInMs,
  };
}
