'use client';

/**
 * The tracking VIEW (final-redesign.md §8.3). It asks where the engine runs
 * (useTrackingOwner): in this page, or in the desktop shell's service host, in
 * which case it maps the published state onto the same context
 * (useHostedTracking). `useTimeTrackingContext()` keeps its shape either way.
 */

import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { toast } from 'sonner';
import { invalidateTimesheetCache } from '@/hooks/useTimesheetData';
import { useAuth } from '@/components/AuthProvider';
import { useTimeTrackingEngine } from './engine';
import { TRACKING_SERVICE } from './protocol';
import { useHostedTracking } from './useHostedTracking';
import { useTrackingOwner } from './useTrackingOwner';
import type { TimeTrackingContextType, TimeTrackingSink, TimerAnchor } from './types';

const TimeTrackingContext = createContext<TimeTrackingContextType | null>(null);

/**
 * The slice of tracking state the app frame reads: the clock's anchor and the
 * one action the user menu needs. Both are referentially stable between
 * transitions, so this context's value only changes when the state does — NOT
 * every second like the full context's `elapsedSeconds`. A frame component that
 * read the full context would re-render at 1 Hz and, per CLAUDE.md known issue 2,
 * pre-empt navigation transitions. The frame must consume this one.
 */
export interface TimerStatus {
  anchor: TimerAnchor | null;
  clockOutAndFlush: () => Promise<void>;
}
const TimerStatusContext = createContext<TimerStatus | null>(null);

export function useTimerStatus(): TimerStatus {
  const ctx = useContext(TimerStatusContext);
  if (!ctx) throw new Error('useTimerStatus must be used within a TimeTrackingProvider');
  return ctx;
}

/** The window-local effects, applied in this window. Module-level, so stable. */
const IN_PAGE_SINK: TimeTrackingSink = {
  notice: ({ kind, title, description }) =>
    (kind === 'error' ? toast.error : toast.info)(title, description ? { description } : undefined),
  timesheetChanged: uid => invalidateTimesheetCache(uid),
  clockedOut: () => {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('bluu:clocked-out'));
  },
};

export function useTimeTrackingContext(): TimeTrackingContextType {
  const ctx = useContext(TimeTrackingContext);
  if (!ctx) throw new Error('useTimeTrackingContext must be used within a TimeTrackingProvider');
  return ctx;
}

export function TimeTrackingProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const services = typeof window === 'undefined' ? undefined : window.electronAPI?.services;
  const owner = useTrackingOwner(services, user);
  const inPage = owner.where === 'page';

  // Always mounted, inert unless this page owns tracking, so the tree below
  // never remounts when that is decided.
  const engine = useTimeTrackingEngine(IN_PAGE_SINK, {
    enabled: inPage,
    resumeSessionId: inPage ? owner.resumeSessionId : null,
  });
  const hosted = useHostedTracking(owner, services, user, IN_PAGE_SINK);
  // Until the shell answers, "clocked out" is not known to be true.
  const undecided = owner.where === 'undecided';
  const inPageValue = useMemo(() => (undecided ? { ...engine, isHydrating: true } : engine), [undecided, engine]);
  const value = hosted ?? inPageValue;

  // The shell never moves tracking to the host while this page is mid-shift.
  // Silent while hydrating: a reload has not ended the session it is resuming.
  const { displayState, isLoading, isHydrating } = engine;
  const hold = displayState !== 'clocked-out' || isLoading;
  useEffect(() => {
    if (inPage && user && !isHydrating) services?.report(TRACKING_SERVICE, { hold });
  }, [inPage, user, services, isHydrating, hold]);

  const status = useMemo<TimerStatus>(
    () => ({ anchor: value.anchor, clockOutAndFlush: value.clockOutAndFlush }),
    [value.anchor, value.clockOutAndFlush],
  );
  return (
    <TimeTrackingContext.Provider value={value}>
      <TimerStatusContext.Provider value={status}>
        {children}
      </TimerStatusContext.Provider>
    </TimeTrackingContext.Provider>
  );
}
