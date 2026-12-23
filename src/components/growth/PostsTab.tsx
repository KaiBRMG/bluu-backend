'use client';

import { useCallback, useMemo, useState } from 'react';
import { FileText } from 'lucide-react';
import { Button, Skeleton } from '@heroui/react';
import { Segmented } from '@/components/filters/Segmented';
import { LoadError } from '@/components/states/LoadError';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { ageHoursOf, refreshStateFor, soonestRefresh } from '@/lib/growth/postMetrics';
import type { GrowthAccount, GrowthPost, GrowthSpendLedger } from '@/types/firestore';
import { PostDrawer, TABLE_METRICS, type TableMetric } from './PostDrawer';
import type { PostHandlers } from './PostDetail';
import { PostsTable } from './PostsTable';
import { RefreshCountdown } from './postUi';
import { TrackPostBar } from './TrackPostBar';

type PostFilter = 'all' | 'live';

/** On the ladder's top rung: read every six hours, so tomorrow shows something different. */
const isLive = (post: GrowthPost) => refreshStateFor(ageHoursOf(post.postedAt)) === 'live';

/**
 * Every post still being refreshed, across the roster. The only home a pasted
 * post has when its author is not a tracked account.
 *
 * Nothing here is live, so nothing pretends to be: the page counts down to the
 * next reading, each row says when it was read, and a number moves only when a
 * new reading replaces an old one. The month's cost sits with the data because
 * every reading is billed.
 */
export function PostsTab({
  posts, activePosts, accounts, spend, loading, error, onRetry, onOpenAccount, onTrack, handlers, onLoadFullHistory,
}: {
  /** All posts, so one stopped from its drawer stays open there. */
  posts: GrowthPost[];
  activePosts: GrowthPost[];
  accounts: GrowthAccount[];
  spend: GrowthSpendLedger | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onOpenAccount: (account: GrowthAccount) => void;
  onTrack: (url: string) => Promise<void>;
  handlers: PostHandlers;
  onLoadFullHistory: (id: string) => Promise<void>;
}) {
  const [filter, setFilter] = useState<PostFilter>('all');
  const [metric, setMetric] = useState<TableMetric>('engagement');
  const [openId, setOpenId] = useState<string | null>(null);

  const openPost = useCallback((post: GrowthPost) => {
    setOpenId(post.id);
    // Opens on the short history it has; the full one replaces it.
    void onLoadFullHistory(post.id);
  }, [onLoadFullHistory]);

  const live = useMemo(() => activePosts.filter(isLive), [activePosts]);
  const visible = filter === 'live' ? live : activePosts;
  const next = useMemo(() => soonestRefresh(activePosts), [activePosts]);

  const accountsByHandle = useMemo(
    () => new Map(accounts.filter((a) => a.platform === 'twitter').map((a) => [a.handleNormalized, a])),
    [accounts],
  );

  return (
    <div className="flex flex-col gap-4">
      <TrackPostBar onTrack={onTrack} isDisabled={loading && posts.length === 0} />

      {error && <LoadError message={error} onRetry={onRetry} />}

      {loading && posts.length === 0 ? (
        <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading posts">
          <Skeleton className="h-10 w-full rounded-xl" />
          <Skeleton className="h-96 w-full rounded-3xl" />
        </div>
      ) : activePosts.length === 0 ? (
        !error && (
          <PageEmptyState
            icon={FileText}
            title="No posts are being refreshed"
            description="Paste an X post link above, or turn on Track posts for an X account to pick up its new posts each night."
          />
        )
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Segmented
              aria-label="Posts shown"
              value={filter}
              options={[
                { value: 'all', label: `All ${activePosts.length}` },
                { value: 'live', label: `Moving now ${live.length}` },
              ]}
              onChange={setFilter}
            />
            <Segmented aria-label="Metric shown" value={metric} options={TABLE_METRICS} onChange={setMetric} />
            <p className="ml-auto text-xs text-muted">
              Next refresh <RefreshCountdown to={next} prefix="in " className="font-medium text-foreground" />
              {spend && <> · <Spend spend={spend} /></>}
            </p>
          </div>

          {visible.length === 0 ? (
            <PageEmptyState
              title="Nothing is moving right now"
              description="Moving now shows posts from their first day."
              action={<Button variant="secondary" onPress={() => setFilter('all')}>Show all posts</Button>}
            />
          ) : (
            <PostsTable
              posts={visible}
              accountsByHandle={accountsByHandle}
              onOpenAccount={onOpenAccount}
              metric={metric}
              onOpen={openPost}
            />
          )}

          <p className="text-xs text-muted">
            Posts refresh about every 6 hours on their first day, then every 12, then daily, then weekly, and stop
            after 30 days.
          </p>
        </>
      )}

      <PostDrawer
        // From the live list, so a refresh updates the open drawer in place.
        post={posts.find((p) => p.id === openId) ?? null}
        handlers={handlers}
        onClose={() => setOpenId(null)}
      />
    </div>
  );
}

/** What Apify billed for posts this month, or an estimate that says it is one. */
function Spend({ spend }: { spend: GrowthSpendLedger }) {
  const month = new Date(`${spend.month}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' });
  return (
    <>
      <span className="font-medium tabular-nums text-foreground">${(spend.actualUsd ?? spend.usd).toFixed(2)}</span>
      {spend.actualUsd == null && ' estimated'} spent on posts in {month}
    </>
  );
}
