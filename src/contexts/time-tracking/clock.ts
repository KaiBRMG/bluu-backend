import type { TimerDisplayState } from '@/types/firestore';
import { anchorSeconds } from '@/components/frame/headerTimerMath';
import type { TimeTrackingContextType, TimerAnchor } from './types';

export const BREAK_DURATION_SECONDS = 2700;     // 45-minute break allowance per period
const WORK_PERIOD_SECONDS           = 8 * 3600; // new break period unlocked every 8 hours since clock-in

/**
 * Total break seconds allowed at `atMs`: 45 minutes from clock-in, plus another
 * 45 for every 8 hours since. Wall-clock on purpose: staff are told "your second
 * break becomes available after 8 hours", so breaks, idle and pauses must never
 * push it back.
 */
export function computeBreakAllowance(clockInMs: number | null, atMs: number): number {
  const sinceClockIn = clockInMs == null ? 0 : Math.max(0, (atMs - clockInMs) / 1000);
  const periods = Math.floor(sinceClockIn / WORK_PERIOD_SECONDS) + 1;
  return periods * BREAK_DURATION_SECONDS;
}

export type ClockFigures = Pick<
  TimeTrackingContextType,
  'elapsedSeconds' | 'breakRemainingSeconds' | 'breakUsedSeconds' | 'breakAllowanceSeconds'
>;

/**
 * Every ticking figure on the context, from an anchor at wall-clock `nowMs`.
 * For a view whose engine runs in the service host: the same results as the
 * engine's own 1 Hz tick, without a message per second.
 */
export function deriveClock(state: TimerDisplayState, anchor: TimerAnchor | null, nowMs: number): ClockFigures {
  if (state === 'clocked-out' || !anchor) {
    return {
      elapsedSeconds: 0,
      breakRemainingSeconds: null,
      breakUsedSeconds: 0,
      breakAllowanceSeconds: BREAK_DURATION_SECONDS,
    };
  }
  if (state === 'on-break') {
    const onBreak = anchor.anchorMs === null ? 0 : Math.max(0, Math.floor((nowMs - anchor.anchorMs) / 1000));
    return {
      elapsedSeconds: anchor.workedBaseSeconds,
      breakRemainingSeconds: anchorSeconds(anchor, nowMs),
      breakUsedSeconds: anchor.breakUsedBaseSeconds + onBreak,
      breakAllowanceSeconds: computeBreakAllowance(anchor.clockInMs, anchor.anchorMs ?? nowMs),
    };
  }
  const elapsedSeconds = anchorSeconds(anchor, nowMs);
  return {
    elapsedSeconds,
    breakRemainingSeconds: null,
    breakUsedSeconds: anchor.breakUsedBaseSeconds,
    breakAllowanceSeconds: computeBreakAllowance(anchor.clockInMs, nowMs),
  };
}

export function sameAnchor(a: TimerAnchor | null, b: TimerAnchor | null): boolean {
  if (a === null || b === null) return a === b;
  return a.state === b.state && a.mode === b.mode && a.baseSeconds === b.baseSeconds && a.anchorMs === b.anchorMs
    && a.workedBaseSeconds === b.workedBaseSeconds && a.breakUsedBaseSeconds === b.breakUsedBaseSeconds
    && a.clockInMs === b.clockInMs;
}
