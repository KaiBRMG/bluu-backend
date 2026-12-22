'use client';

/**
 * The tracking VIEW (final-redesign.md §8.3). Today it mounts the engine
 * in-process, which is exactly the previous TimeTrackingProvider; in v2.0
 * build A it will instead map the shell broker's published state onto the
 * same context. `useTimeTrackingContext()` keeps its shape either way.
 */

import { createContext, useContext, type ReactNode } from 'react';
import { toast } from 'sonner';
import { invalidateTimesheetCache } from '@/hooks/useTimesheetData';
import { useTimeTrackingEngine } from './engine';
import type { TimeTrackingContextType, TimeTrackingSink } from './types';

const TimeTrackingContext = createContext<TimeTrackingContextType | null>(null);

/** The window-local effects, applied in this window. Module-level, so stable. */
const IN_PAGE_SINK: TimeTrackingSink = {
  notice: ({ kind, title, description }) => {
    if (kind === 'error') toast.error(title, description ? { description } : undefined);
    else toast.info(title, description ? { description } : undefined);
  },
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
  return (
    <TimeTrackingContext.Provider value={value}>
      {children}
    </TimeTrackingContext.Provider>
  );
}
