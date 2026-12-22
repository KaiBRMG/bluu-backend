'use client';

/**
 * Stable import path for time tracking. The engine and the view were split in
 * v2.0 tracking step 1 (final-redesign.md §8.3); consumers keep importing from
 * here and see no change.
 *
 *   ./time-tracking/engine.ts  every rule, timer and effect (useTimeTrackingEngine)
 *   ./time-tracking/view.tsx   TimeTrackingProvider + useTimeTrackingContext
 *   ./time-tracking/types.ts   the context shape, TimerAnchor, TimeTrackingSink
 */

export { TimeTrackingProvider, useTimeTrackingContext, useTimerStatus } from './time-tracking/view';
export type { TimeTrackingContextType, TimerAnchor } from './time-tracking/types';
