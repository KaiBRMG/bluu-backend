import type { TimerAnchor } from '@/contexts/time-tracking/types';

/**
 * Seconds to show for an anchor at wall-clock `nowMs` — the same arithmetic as
 * the engine's own tick and the native timer widget (lib/timerWidget.ts), so
 * the header, the Time Tracking page and the tray cannot disagree.
 *
 * - `count-up`: the base plus time since the anchor (working).
 * - `count-down`: the base minus time since the anchor, floored at 0 (a break).
 * - `frozen`: the base (idle, paused).
 */
export function anchorSeconds(anchor: TimerAnchor, nowMs: number): number {
  if (anchor.mode === 'frozen' || anchor.anchorMs === null) return Math.max(0, Math.floor(anchor.baseSeconds));
  const delta = Math.max(0, Math.floor((nowMs - anchor.anchorMs) / 1000));
  return anchor.mode === 'count-up'
    ? Math.floor(anchor.baseSeconds) + delta
    : Math.max(0, Math.floor(anchor.baseSeconds) - delta);
}

/** `HH:MM:SS` for a whole number of seconds. */
export function formatHms(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
