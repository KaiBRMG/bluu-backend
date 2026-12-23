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

export const DEFAULT_SPIKE_THRESHOLD = 12;
export const SPIKE_THRESHOLD_MIN = 5;
export const SPIKE_THRESHOLD_MAX = 30;
export const SPIKE_THRESHOLD_STEP = 1;
