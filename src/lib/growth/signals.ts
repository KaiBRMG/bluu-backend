/**
 * Growth Tracking — "Signals": the accounts that are growing unusually fast
 * right now.
 *
 * Pure, like the rest of `src/lib/growth`: no Firestore, no React. It reads the
 * same day-keyed series everything else does and adds no field to any document —
 * a signal is derived on every render, so there is nothing to keep in sync and
 * nothing to backfill.
 *
 * ── The window is the page's period ─────────────────────────────────────────
 * One period control drives the figures, the signals and the cards, so every
 * number on screen describes the same stretch of time.
 *
 * ── Why the threshold is a control and not a constant ───────────────────────
 * There is no correct value. A repost farm doing +12%/week is ordinary; a 684k
 * page doing +12%/week is extraordinary. Rather than pick a number and defend
 * it, the page exposes it and defaults to a figure that produces a useful
 * handful on the current roster. It is view state only — nothing is written.
 */

import { deltaFor, type DayMap } from './metrics';

export const DEFAULT_SPIKE_THRESHOLD = 12;
export const SPIKE_THRESHOLD_MIN = 5;
export const SPIKE_THRESHOLD_MAX = 30;
export const SPIKE_THRESHOLD_STEP = 1;

export interface GrowthSignal {
  accountId: string;
  /** Growth over the period, in percent. At or above the active threshold. */
  percent: number;
}

/**
 * The accounts at or above `threshold` since `from`, strongest first.
 *
 * Measured across the **whole roster**, ignoring the page's platform/category
 * filter: the strip's job is to interrupt with something the reader was not
 * already looking at. The grid below it is the filtered view; this is not.
 *
 * Only positive movement counts: a collapse is a different alarm. An account
 * whose change cannot be measured (`deltaFor` returns `null`) is left out,
 * never counted as zero.
 */
export function signalsFor(
  accounts: ReadonlyArray<{ id: string; isActive: boolean }>,
  seriesById: ReadonlyMap<string, DayMap>,
  threshold: number,
  from: string | null,
): GrowthSignal[] {
  const signals: GrowthSignal[] = [];
  for (const account of accounts) {
    // A stopped account's readings are frozen history, not news.
    if (!account.isActive) continue;
    const { percent } = deltaFor(seriesById.get(account.id) ?? {}, from);
    if (percent !== null && percent >= threshold) signals.push({ accountId: account.id, percent });
  }
  return signals.sort((a, b) => b.percent - a.percent);
}
