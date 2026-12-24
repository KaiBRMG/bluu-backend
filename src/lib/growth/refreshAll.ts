/**
 * Growth Tracking — what "Refresh all" reads, and roughly what it costs.
 *
 * Pure, so the confirm dialog quotes the same accounts, posts and price that the
 * route then buys. The route re-derives all of it: the dialog is a quote, never
 * an instruction.
 */

import { MANUAL_REFRESH_COOLDOWN_MS, isReadHalted } from '@/lib/growth/metrics';
import { MANUAL_SYNC_COOLDOWN_MS } from '@/lib/growth/postMetrics';
import type { GrowthPlatform } from '@/lib/growth/platform';
import type { GrowthAccount, GrowthPost } from '@/types/firestore';

/** Planning price per profile read. What Apify really billed is on the Usage dialog. */
export const PROFILE_UNIT_COST_USD: Record<GrowthPlatform, number> = { facebook: 0.01, twitter: 0.004 };

/** $0.15 per 1,000 delivered rows, no minimum. Platform usage comes on top. */
export const UNIT_COST_PER_RESULT = 0.00015;

/**
 * Circuit breaker on a single post refresh. Bounds the worst case at
 * 200 × $0.00015 = $0.03 per run, whatever the roster has grown to.
 */
export const MAX_REFRESH_PER_RUN = 200;

const cooledDown = (at: string | null | undefined, windowMs: number, now: number) =>
  !at || now - Date.parse(at) >= windowMs;

/**
 * Tracked, not Stopped, and not read by hand in the last 15 minutes.
 *
 * Stopped accounts are left out on purpose. Restarting one is a decision about
 * that account, made on its own Refresh now; a bulk press is not that decision,
 * and would pay for the same failure on every one of them.
 */
export function accountsToRefresh(accounts: GrowthAccount[], now: number): GrowthAccount[] {
  return accounts.filter((a) =>
    a.isActive && !isReadHalted(a) && cooledDown(a.lastManualRefreshAt, MANUAL_REFRESH_COOLDOWN_MS, now));
}

/** The same rule for posts, stalest first, capped at one run. */
export function postsToRefresh(posts: GrowthPost[], now: number): GrowthPost[] {
  return posts
    .filter((p) => p.isActive && !isReadHalted(p) && cooledDown(p.lastManualSyncAt, MANUAL_SYNC_COOLDOWN_MS, now))
    .sort((a, b) => (a.nextRefreshAt ?? '').localeCompare(b.nextRefreshAt ?? ''))
    .slice(0, MAX_REFRESH_PER_RUN);
}

export function estimateRefreshAllUsd(accounts: GrowthAccount[], postCount: number): number {
  const profiles = accounts.reduce((sum, a) => sum + PROFILE_UNIT_COST_USD[a.platform], 0);
  return profiles + postCount * UNIT_COST_PER_RESULT;
}

/**
 * When the first tracked account can be read again, for a button with nothing
 * to read right now. `null` when no account is waiting on the clock.
 */
export function nextRefreshAllFrom(accounts: GrowthAccount[]): string | null {
  return accounts
    .filter((a) => a.isActive && !isReadHalted(a))
    .reduce<string | null>((min, { lastManualRefreshAt: at }) => (at && (!min || at < min) ? at : min), null);
}
