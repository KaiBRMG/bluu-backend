import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '@/lib/middleware/withAuth';
import { handleApiError } from '@/lib/middleware/apiHelpers';
import {
  MANUAL_SYNC_COOLDOWN_MS,
  checkGrowthAccess,
  checkSpendCeiling,
  getGrowthPost,
  recordPostFailures,
  recordPostReadings,
  recordSpend,
  runTweetLookup,
  spendCeilingResponse,
  stampManualSync,
} from '@/lib/services/growthPostsService';
import type { DecodedIdToken } from 'firebase-admin/auth';

/** A scraper call, so more than a default lambda's ten seconds. */
export const maxDuration = 60;

/**
 * POST /api/smm/growth/posts/[tweetId]/sync — read this post now.
 *
 * ── The cooldown is server-side, and that is the point ──────────────────────
 * A client-side timer is not a cooldown (cross-cutting rule 10): it is a
 * suggestion anyone can skip with a devtools console, and every skip spends
 * money. `lastManualSyncAt` lives on the document, is written by this route, and
 * is what a second request is refused against.
 */
export const POST = withAuth(async (
  _request: NextRequest,
  token: DecodedIdToken,
  params: Promise<{ tweetId: string }>,
) => {
  try {
    const denied = await checkGrowthAccess(token.uid);
    if (denied) return denied;

    const { tweetId } = await params;
    const post = await getGrowthPost(tweetId);
    if (!post) return NextResponse.json({ error: 'Post not found' }, { status: 404 });

    if (post.lastManualSyncAt) {
      const elapsed = Date.now() - Date.parse(post.lastManualSyncAt);
      if (elapsed < MANUAL_SYNC_COOLDOWN_MS) {
        const waitMinutes = Math.ceil((MANUAL_SYNC_COOLDOWN_MS - elapsed) / 60_000);
        return NextResponse.json({
          error: `This post was refreshed by hand less than ${Math.round(MANUAL_SYNC_COOLDOWN_MS / 60_000)} minutes ago. Try again in ${waitMinutes} minute${waitMinutes === 1 ? '' : 's'} — engagement rarely moves enough in that window to be worth another read.`,
          retryAfterMs: MANUAL_SYNC_COOLDOWN_MS - elapsed,
        }, { status: 429 });
      }
    }

    const { blocked, ledger } = await checkSpendCeiling();
    if (blocked) return spendCeilingResponse(ledger);

    const call = await runTweetLookup([tweetId]);
    await recordSpend(call.billedResults);

    const scraped = call.results[0];
    if (scraped) await recordPostReadings([{ post: scraped, existing: post }]);

    // Stamped whether or not the target resolved: every run costs platform
    // usage, so a post that has been deleted must not become a free retry loop.
    // A miss extends the post's failure streak; this route is also how a
    // Stopped post is retried, so a hit (above) is what clears it.
    await recordPostFailures(
      scraped ? [] : [post],
      'The scraper returned nothing for this post. It may have been deleted, or the account may have been made private.',
    );
    await stampManualSync(tweetId);

    if (!scraped) {
      return NextResponse.json({
        error: 'We could not read that post just now. It may have been deleted, or the account may be private — its existing readings have been kept.',
      }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      post: await getGrowthPost(tweetId),
      estimatedCostUsd: Number(call.costUsd.toFixed(4)),
    });
  } catch (error) {
    return handleApiError(error, 'POST /api/smm/growth/posts/[tweetId]/sync');
  }
});
