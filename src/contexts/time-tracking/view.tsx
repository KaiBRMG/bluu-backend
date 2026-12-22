'use client';

/**
 * The tracking VIEW (final-redesign.md §8.3). Today it mounts the engine
 * in-process, which is exactly the previous TimeTrackingProvider; in v2.0
 * build A it will instead map the shell broker's published state onto the
 * same context. `useTimeTrackingContext()` keeps its shape either way.
 */

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { toast } from 'sonner';
import { invalidateTimesheetCache } from '@/hooks/useTimesheetData';
import { useTimeTrackingEngine } from './engine';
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
  const value = useTimeTrackingEngine(IN_PAGE_SINK);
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
