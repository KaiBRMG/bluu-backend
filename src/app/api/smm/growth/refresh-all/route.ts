import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '@/lib/middleware/withAuth';
import { handleApiError } from '@/lib/middleware/apiHelpers';
import {
  MAX_TRACKED_ACCOUNTS,
  checkGrowthAccess,
  claimAccountsForRefresh,
  readFollowers,
} from '@/lib/services/growthTrackingService';
import {
  checkSpendCeiling,
  recordPostFailures,
  recordPostReadings,
  recordSpend,
  runTweetLookup,
  selectPostsForRefreshAll,
  stampManualSyncMany,
  type PostReading,
} from '@/lib/services/growthPostsService';
import type { GrowthPost } from '@/types/firestore';
import type { DecodedIdToken } from 'firebase-admin/auth';

/** Whole-roster actor runs, side by side: the same allowance as the nightly cron. */
export const maxDuration = 300;

/**
 * POST /api/smm/growth/refresh-all — read every tracked account and post now.
 *
 * ═══ ONE PRESS COSTS ABOUT AS MUCH AS A NIGHT ═══════════════════════════════
 * ~$0.36 at 72 accounts, plus at most $0.03 for posts. What holds that line:
 *
 *  1. One run per platform and one tweet run, never one per account.
 *  2. The accounts are claimed in a transaction before anything is bought, so
 *     simultaneous presses cannot both pay, and the 15-minute cooldown stands
 *     even if the scrape fails.
 *  3. Stopped items are skipped, and so is anything read by hand in the last 15
 *     minutes (`lib/growth/refreshAll.ts`).
 *  4. It never searches for new posts: that is up to 20 results per account.
 *
 * Takes no input. Not cacheable: it is a billed write.
 */
export const POST = withAuth(async (_request: NextRequest, token: DecodedIdToken) => {
  try {
    const denied = await checkGrowthAccess(token.uid);
    if (denied) return denied;

    const { active, claimed } = await claimAccountsForRefresh();
    if (active > MAX_TRACKED_ACCOUNTS) {
      return NextResponse.json({
        error: `${active} accounts are tracked, over the limit of ${MAX_TRACKED_ACCOUNTS}, so nothing was read or billed. Stop tracking some first.`,
      }, { status: 409 });
    }
    if (claimed.length === 0) {
      return NextResponse.json({
        error: 'There is nothing to read: every tracked account was refreshed in the last 15 minutes, or has stopped after failed reads.',
      }, { status: 429 });
    }

    // Settled separately: followers and posts are different bills and
    // collections, and one failing must not discard the other.
    const [followers, posts] = await Promise.allSettled([readFollowers(claimed), readPosts()]);
    if (followers.status === 'rejected') throw followers.reason;
    if (posts.status === 'rejected') console.error('[growth/refresh-all] post read failed:', posts.reason);

    return NextResponse.json({
      accountsRead: followers.value.recorded,
      accountsFailed: followers.value.failed,
      ...(posts.status === 'fulfilled'
        ? posts.value
        : { postsRead: 0, postsFailed: 0, postsSkipped: 'The post read failed. The next scheduled one will try again.' }),
    });
  } catch (error) {
    return handleApiError(error, 'POST /api/smm/growth/refresh-all');
  }
});

async function readPosts(): Promise<{ postsRead: number; postsFailed: number; postsSkipped: string | null }> {
  const { blocked } = await checkSpendCeiling();
  if (blocked) {
    return {
      postsRead: 0,
      postsFailed: 0,
      postsSkipped: 'This month’s post-refresh ceiling has been reached, so only followers were read.',
    };
  }

  const requested = await selectPostsForRefreshAll();
  if (requested.length === 0) return { postsRead: 0, postsFailed: 0, postsSkipped: null };

  // Before the run, so no post's own Refresh now can buy it again meanwhile.
  await stampManualSyncMany(requested.map((p) => p.id));
  const call = await runTweetLookup(requested.map((p) => p.id));
  await recordSpend(call.billedResults);

  const byId = new Map(call.results.map((p) => [p.tweetId, p]));
  const readings: PostReading[] = [];
  const missing: GrowthPost[] = [];
  for (const existing of requested) {
    const post = byId.get(existing.id);
    if (post) readings.push({ post, existing });
    else missing.push(existing);
  }
  await recordPostReadings(readings);
  await recordPostFailures(
    missing,
    'The scraper returned nothing for this post. It may have been deleted, or the account may have been made private.',
  );
  return { postsRead: readings.length, postsFailed: missing.length, postsSkipped: null };
}
