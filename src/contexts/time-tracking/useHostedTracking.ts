'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import type { User } from 'firebase/auth';
import type { ServicesAPI } from '@/types/electron';
import { appendEvent } from '@/lib/localBuffer';
import { deriveClock } from './clock';
import { TRACKING_COMMANDS, TRACKING_SERVICE, type TrackingCommand, type TrackingNotice } from './protocol';
import type { TimeTrackingContextType, TimeTrackingSink } from './types';
import type { TrackingOwner } from './useTrackingOwner';

const RECONNECTING_AFTER_MS = 5_000;
/** Sign-out waits this long for the host before closing the session from here. */
const FLUSH_PATIENCE_MS = 15_000;
const TOAST_ID = 'tracking-host';

/**
 * The tracking context when the engine runs in the service host: published
 * state in, commands out, and the ticking figures derived from the anchor.
 * Null while this page runs the engine itself.
 */
export function useHostedTracking(
  owner: TrackingOwner,
  services: ServicesAPI | undefined,
  user: User | null,
  sink: TimeTrackingSink,
): TimeTrackingContextType | null {
  const hosted = owner.where === 'host';
  const status = hosted ? owner.status : null;
  const published = hosted ? owner.state : null;
  const stopped = status?.phase === 'stopped';

  // A session this page had to close itself because the host could not.
  const [closedSessionId, setClosedSessionId] = useState<string | null>(null);
  const state = published && published.sessionId !== null && published.sessionId === closedSessionId ? null : published;
  const displayState = state?.displayState ?? 'clocked-out';
  const anchor = state?.anchor ?? null;
  const sessionId = state?.sessionId ?? null;

  // ── Clock ──
  // Stopped means nothing is being recorded: hold the clock where it stopped.
  const frozenAt = stopped ? status.since : null;
  const [now, setNow] = useState(() => Date.now());
  const ticking = hosted && frozenAt === null && anchor !== null && anchor.mode !== 'frozen';
  useEffect(() => {
    if (!ticking) return;
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, 1000);
    window.addEventListener('focus', tick);
    return () => {
      clearInterval(id);
      window.removeEventListener('focus', tick);
    };
  }, [ticking, anchor]);
  // `now` may predate a transition by up to a second; the anchor never does.
  const at = frozenAt ?? Math.max(now, anchor?.anchorMs ?? 0);
  const { elapsedSeconds, breakRemainingSeconds, breakUsedSeconds, breakAllowanceSeconds } =
    deriveClock(displayState, anchor, at);

  // ── Commands ──
  const [pending, setPending] = useState(0);
  const send = useCallback(async (op: TrackingCommand): Promise<boolean> => {
    if (!services) return false;
    setPending(n => n + 1);
    try {
      const res = await services.command(TRACKING_SERVICE, op);
      if (!res.ok) console.error(`[TimeTracking] '${op}' failed in the service host:`, res.error);
      return res.ok;
    } catch (err) {
      console.error(`[TimeTracking] '${op}' could not reach the service host:`, err);
      return false;
    } finally {
      setPending(n => n - 1);
    }
  }, [services]);

  /**
   * Close the session from this page, as the engine's own soft clock-out does:
   * an end in the log, then tell the server. The log uploads at the next start.
   * Only for a host that is stopped, or about to be by the sign-out this serves.
   */
  const closeHere = useCallback(async () => {
    if (!sessionId || !user) return;
    setClosedSessionId(sessionId);
    try {
      await appendEvent(sessionId, { type: 'clock-out', timestamp: frozenAt ?? Date.now() });
      const idToken = await user.getIdToken();
      await fetch('/api/time-tracking/clock-out', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({ sessionId }),
      });
    } catch (err) {
      console.error('[TimeTracking] Closing the session from the page failed:', err);
    }
    sink.timesheetChanged(user.uid);
  }, [sessionId, user, frozenAt, sink]);

  const failed = useCallback(() => {
    toast.error('Time tracking did not respond. Please try again.');
  }, []);

  const actions = useMemo(() => {
    const run = (op: TrackingCommand) => async () => { if (!(await send(op))) failed(); };
    const all = Object.fromEntries(TRACKING_COMMANDS.map(op => [op, run(op)])) as Record<TrackingCommand, () => Promise<void>>;
    return {
      ...all,
      startTracking: async () => {
        if (stopped) await services?.retry(TRACKING_SERVICE);
        await all.startTracking();
      },
      stopTracking: async () => {
        if (!stopped) return all.stopTracking();
        await closeHere();
        sink.clockedOut();
      },
      // Every sign-out awaits this, so it must end, and must not throw.
      clockOutAndFlush: async () => {
        if (displayState === 'clocked-out' && !stopped && state) return;
        const patience = new Promise<boolean>(resolve => setTimeout(() => resolve(false), FLUSH_PATIENCE_MS));
        const done = !stopped && await Promise.race([send('clockOutAndFlush'), patience]);
        if (!done) await closeHere();
      },
    };
  }, [send, failed, stopped, services, closeHere, sink, displayState, state]);

  // ── Messages from the host ──
  useEffect(() => {
    if (!services || !hosted) return;
    return services.onNotice(({ service, payload }) => {
      if (service !== TRACKING_SERVICE) return;
      const notice = payload as TrackingNotice;
      if (notice.type === 'notice') sink.notice(notice.notice);
      else if (notice.type === 'timesheetChanged') sink.timesheetChanged(notice.uid);
      else sink.clockedOut();
    });
  }, [services, hosted, sink]);

  // ── Say when it is not running ──
  const interrupted = status?.phase === 'starting' && published !== null;
  useEffect(() => {
    if (stopped) {
      toast.error('Time tracking has stopped', {
        id: TOAST_ID,
        description: 'Your time is not being recorded.',
        duration: Infinity,
        action: { label: 'Retry', onClick: () => { void services?.retry(TRACKING_SERVICE); } },
      });
      return () => { toast.dismiss(TOAST_ID); };
    }
    if (!interrupted) return;
    const timer = setTimeout(() => {
      toast.loading('Reconnecting time tracking…', { id: TOAST_ID, duration: Infinity });
    }, RECONNECTING_AFTER_MS);
    return () => {
      clearTimeout(timer);
      toast.dismiss(TOAST_ID);
    };
  }, [stopped, interrupted, services]);

  const breakBlock = state?.breakBlock ?? null;
  const isLoading = pending > 0 || (state?.isLoading ?? false);
  // Nothing heard yet is "not known", never "clocked out". Once stopped there
  // is nothing left to wait for, and Clock In has to work: it is a retry.
  const isHydrating = published === null && !stopped;

  return useMemo(() => (hosted ? {
    displayState, sessionId, anchor, elapsedSeconds, breakRemainingSeconds, breakUsedSeconds,
    breakAllowanceSeconds, breakBlock, isLoading, isHydrating, ...actions,
  } : null), [
    hosted, displayState, sessionId, anchor, elapsedSeconds, breakRemainingSeconds, breakUsedSeconds,
    breakAllowanceSeconds, breakBlock, isLoading, isHydrating, actions,
  ]);
}
