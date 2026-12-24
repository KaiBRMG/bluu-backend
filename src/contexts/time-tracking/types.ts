import type { TimerDisplayState } from '@/types/firestore';
import type { BreakBlockWindow } from '@/lib/shiftBreakPolicy';
import type { TimerWidgetMode, TimerWidgetState } from '@/lib/timerWidget';

/**
 * What a view can derive its own clock from (final-redesign.md §8.2). The same
 * shape the timer widget receives (time-tracking.md §7): a base and the instant
 * it was true, so a clock that ticks from it never re-renders anything else
 * and cannot drift from the widget. Null while clocked out.
 */
export interface TimerAnchor {
  state: TimerWidgetState;
  mode: TimerWidgetMode;
  /** Seconds on the clock at `anchorMs` (the whole value when `frozen`). */
  baseSeconds: number;
  /** Wall-clock ms at which `baseSeconds` was true; null when `frozen`. */
  anchorMs: number | null;
  /** Worked seconds banked before the current segment (`baseSeconds` except on a break). */
  workedBaseSeconds: number;
  /** Break seconds used before the current break. */
  breakUsedBaseSeconds: number;
  /** The session's clock-in, which the break allowance counts from. */
  clockInMs: number | null;
}

/**
 * The context's shape — unchanged for every consumer, plus `anchor`.
 * `elapsedSeconds` still ticks at 1 Hz for compatibility; new clocks should
 * derive from `anchor` instead so they do not re-render at 1 Hz.
 */
export interface TimeTrackingContextType {
  displayState:          TimerDisplayState;
  sessionId:             string | null;
  elapsedSeconds:        number;
  anchor:                TimerAnchor | null;
  breakRemainingSeconds: number | null;
  breakUsedSeconds:      number;
  breakAllowanceSeconds: number;  // total break seconds allowed so far (grows every 8h since clock-in)
  /** Non-null while a break may not start: first/last hour of a scheduled shift (§3g). */
  breakBlock:            BreakBlockWindow | null;
  startTracking:         () => Promise<void>;
  stopTracking:          () => Promise<void>;
  pauseTracking:         () => Promise<void>;
  resumeFromPause:       () => Promise<void>;
  startBreak:            () => Promise<void>;
  endBreak:              () => Promise<void>;
  clockOutAndFlush:      () => Promise<void>;
  isLoading:             boolean;
  isHydrating:           boolean;
}

/** A message the engine wants shown to the person, in whichever window they are looking at. */
export interface TimeTrackingNotice {
  kind: 'info' | 'error';
  title: string;
  description?: string;
}

/**
 * The engine's window-local side effects, injected by the view that mounts it
 * (REDESIGN.md §2.4: each view repeats these itself). In-page today; when the
 * engine moves to the shell host, the host's sink forwards them to the tabs.
 */
export interface TimeTrackingSink {
  notice(notice: TimeTrackingNotice): void;
  /** A session started or ended: drop this window's cached timesheet. */
  timesheetChanged(uid: string): void;
  /** A manual clock-out completed (UpdateAvailableBanner re-surfaces on it). */
  clockedOut(): void;
}
