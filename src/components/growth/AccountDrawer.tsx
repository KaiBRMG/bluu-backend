'use client';

import { useMemo, useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { CircleStop, Play, Star, TriangleAlert } from 'lucide-react';
import { Accordion, Alert, Button, Drawer, Link, Skeleton, toast } from '@heroui/react';
import { Segmented } from '@/components/filters/Segmented';
import { SwitchRow } from '@/components/settings/SwitchRow';
import { NO_DRAG } from '@/lib/drawerDrag';
import {
  MANUAL_REFRESH_COOLDOWN_MS, RANGE_DAYS, RANGE_LABEL, STOPPED_HINT, STOPPED_SUMMARY, deltaFor, formatCount,
  pointsFor, rangeStart, readProblemOf, type DayMap, type GrowthRange,
} from '@/lib/growth/metrics';
import { formatAge, soonestRefresh } from '@/lib/growth/postMetrics';
import { PLATFORM_LABEL } from '@/lib/growth/platform';
import type { GrowthCategory } from '@/lib/growth/category';
import type { RefreshAccountResult, TrackPostsResult } from '@/hooks/useGrowthTracking';
import type { GrowthAccount, GrowthPost } from '@/types/firestore';
import { AccountAvatar, DeltaValue, PlatformChip, ReadProblemBadge } from './growthUi';
import { CategorySelect } from './CategorySelect';
import { PostCard } from './PostCard';
import { RefreshButton, type PostHandlers } from './PostDetail';
import { RefreshCountdown, useCooldownMinutes, useSlowNow } from './postUi';
import { TrackPostBar } from './TrackPostBar';
import { useSetCategory } from './useSetCategory';
import type { TrackingControls } from './useStopTracking';
import { useTrackPosts } from './useTrackPosts';

const HistoryChart = dynamic(() => import('./HistoryChart').then((m) => m.HistoryChart), {
  ssr: false,
  loading: () => <Skeleton className="h-48 w-full rounded-xl" />,
});

const WINDOWS = (Object.keys(RANGE_DAYS) as GrowthRange[]).map((r) => ({ value: r, label: r === 'all' ? 'All' : r }));

const formatDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', {
  day: 'numeric', month: 'short', timeZone: 'UTC',
});

export interface AccountDrawerProps {
  days: DayMap;
  /** The page's period: where this account's own window starts. */
  range: GrowthRange;
  /** Only this account's posts. */
  posts: GrowthPost[];
  postsLoading: boolean;
  postHandlers: PostHandlers;
  onTrackPost: (url: string) => Promise<void>;
  onLoadFullHistory: (id: string) => Promise<void>;
  onSetTrackPosts: (id: string, trackPosts: boolean) => Promise<TrackPostsResult>;
  onSetCategory: (id: string, category: GrowthCategory | null) => Promise<void>;
  onRefresh: (id: string) => Promise<RefreshAccountResult>;
  tracking: TrackingControls;
  /** Whether it is on the viewer's home widget. */
  pinned: boolean;
  onTogglePin: (account: GrowthAccount) => void;
}

/** One account over whichever tab is showing, so opening one is a peek. */
export function AccountDrawer({ account, onClose, ...props }: AccountDrawerProps & {
  account: GrowthAccount | null;
  onClose: () => void;
}) {
  return (
    <Drawer>
      <Drawer.Backdrop isOpen={account !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
        <Drawer.Content placement="right">
          <Drawer.Dialog {...NO_DRAG} className="w-full max-w-2xl">
            <Drawer.CloseTrigger />
            {/* Keyed, so another account never inherits this one's window or open post. */}
            {account && <AccountContents key={account.id} account={account} {...props} />}
          </Drawer.Dialog>
        </Drawer.Content>
      </Drawer.Backdrop>
    </Drawer>
  );
}

/**
 * In order: what is wrong, how current it is, the follower line, then the posts
 * (newest first: engagement only accumulates, so ranking by it would put the
 * oldest posts permanently on top), then what else the scraper returned.
 */
function AccountContents({
  account, days, range, posts, postsLoading, postHandlers, onTrackPost, onLoadFullHistory,
  onSetTrackPosts, onSetCategory, onRefresh, tracking, pinned, onTogglePin,
}: AccountDrawerProps & { account: GrowthAccount }) {
  const { busyId: categoryBusyId, setCategory } = useSetCategory(onSetCategory);
  const isX = account.platform === 'twitter';
  const changing = tracking.busyId === account.id;

  return (
    <>
      <Drawer.Header>
        <div className="flex items-center gap-3 pr-12">
          <AccountAvatar account={account} className="size-11 text-base" />
          <div className="min-w-0 flex-1">
            <Drawer.Heading className="truncate">@{account.handle}</Drawer.Heading>
            <Link href={account.profileUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-muted">
              View on {PLATFORM_LABEL[account.platform]}<Link.Icon />
            </Link>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PlatformChip platform={account.platform} />
          <ReadProblemBadge item={account} subject="account" />
          <CategorySelect
            className="w-44"
            platform={account.platform}
            value={account.category}
            aria-label={`Category for @${account.handle}`}
            isDisabled={categoryBusyId === account.id}
            onChange={(next) => void setCategory(account, next)}
          />
          <div className="ml-auto flex items-center gap-2">
            <Button size="sm" variant="tertiary" aria-pressed={pinned} onPress={() => onTogglePin(account)}>
              <Star className={pinned ? 'size-4 fill-accent text-accent' : 'size-4'} aria-hidden />
              {pinned ? 'Pinned to home' : 'Pin to home'}
            </Button>
            {account.isActive ? (
              <Button size="sm" variant="tertiary" isPending={changing} onPress={() => tracking.stop(account)}>
                <CircleStop className="size-4" aria-hidden />
                Stop tracking
              </Button>
            ) : (
              <Button size="sm" variant="secondary" isPending={changing} onPress={() => tracking.resume(account)}>
                <Play className="size-4" aria-hidden />
                Resume tracking
              </Button>
            )}
          </div>
        </div>
      </Drawer.Header>

      <Drawer.Body className="flex flex-col gap-6 text-foreground">
        {account.lastScrapeStatus === 'failed' && account.lastScrapeError && (
          <Alert status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>The last read failed</Alert.Title>
              <Alert.Description>{account.lastScrapeError}</Alert.Description>
            </Alert.Content>
          </Alert>
        )}

        <RefreshLine account={account} trackedPosts={isX ? posts.filter((p) => p.isActive).length : 0} onRefresh={onRefresh} />
        <Followers days={days} range={range} />
        {isX ? (
          <Posts
            account={account}
            posts={posts}
            loading={postsLoading}
            handlers={postHandlers}
            onTrackPost={onTrackPost}
            onLoadFullHistory={onLoadFullHistory}
            onSetTrackPosts={onSetTrackPosts}
          />
        ) : (
          <p className="text-muted">Post tracking is available for X accounts only.</p>
        )}
        <Facts account={account} />
      </Drawer.Body>
    </>
  );
}

function Section({ title, aside, children }: { title: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h3 className="text-sm font-medium">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

/**
 * How current the figures are, and the one control that changes that. A refresh
 * is two billed calls, so the price is on screen, not in a tooltip. An account
 * someone stopped cannot be refreshed: stopping is the instruction to stop
 * spending. One the schedule gave up on can, because this is its way back.
 */
function RefreshLine({ account, trackedPosts, onRefresh }: {
  account: GrowthAccount;
  /** How many of this account's posts a press would also read. */
  trackedPosts: number;
  onRefresh: (id: string) => Promise<RefreshAccountResult>;
}) {
  const [busy, setBusy] = useState(false);
  const now = useSlowNow();
  const minutesLeft = useCooldownMinutes(account.lastManualRefreshAt, MANUAL_REFRESH_COOLDOWN_MS);
  const halted = readProblemOf(account) === 'stopped';
  const willRead = trackedPosts > 0
    ? `followers and ${trackedPosts} tracked post${trackedPosts === 1 ? '' : 's'}`
    : 'followers';

  // The nightly read is a fact about the system, not the account: 00:00 UTC.
  const nextRead = new Date(now).setUTCHours(24, 0, 0, 0);

  const run = async () => {
    setBusy(true);
    try {
      const result = await onRefresh(account.id);
      // The two calls fail independently, so each half is reported as it went.
      const read = [
        result.followersRead && 'followers',
        result.postsRead > 0 && `${result.postsRead} post${result.postsRead === 1 ? '' : 's'}`,
      ].filter(Boolean);
      if (read.length === 0) {
        toast.warning(result.postsSkipped
          ?? `Nothing came back for @${account.handle}. Its existing history is unchanged.`);
      } else {
        toast.success(`Read @${account.handle}’s ${read.join(' and ')}.`, {
          description: [
            result.postsSkipped,
            result.refreshedAlongside > 0
              && `${result.refreshedAlongside} other post${result.refreshedAlongside === 1 ? '' : 's'} came with the same call at no extra cost.`,
          ].filter(Boolean).join(' ') || undefined,
        });
      }
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : `Could not refresh @${account.handle}.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface-secondary px-4 py-3">
      <div className="min-w-0 flex-1">
        <p>
          {!account.isActive
            ? 'Not tracked'
            : halted
              ? STOPPED_SUMMARY
              : <>Next read <RefreshCountdown to={nextRead} prefix="in " className="font-medium" /></>}
          <span className="text-muted"> · followers read {formatAge(account.lastScrapeAt, new Date(now))}</span>
        </p>
        <p className="text-xs text-muted">
          {!account.isActive
            ? 'It costs nothing and is not read. Resume tracking to read it again.'
            : busy
              ? 'This usually takes 10 to 30 seconds.'
              : `${halted ? `${STOPPED_HINT} ` : ''}Refresh now reads ${willRead}. ${trackedPosts > 0 ? 'Both are' : 'It is'} billed.`}
        </p>
      </div>
      <RefreshButton minutesLeft={minutesLeft} pending={busy} isDisabled={!account.isActive} onPress={() => void run()} />
    </div>
  );
}

/** The window starts at the page's period and changes only this section. */
function Followers({ days, range }: { days: DayMap; range: GrowthRange }) {
  const [window, setWindow] = useState<GrowthRange>(range);
  const { delta, points } = useMemo(() => {
    const from = rangeStart(window);
    return { delta: deltaFor(days, from), points: pointsFor(days, from, 'absolute') };
  }, [days, window]);

  return (
    <Section
      title="Followers"
      aside={<Segmented aria-label="Follower window" size="sm" value={window} options={WINDOWS} onChange={setWindow} />}
    >
      <p className="flex flex-wrap items-baseline gap-2.5">
        <span className="text-2xl font-semibold tabular-nums">{delta.last === null ? '—' : formatCount(delta.last)}</span>
        <DeltaValue delta={delta} className="font-medium" />
        <span className="text-xs text-muted">{window === 'all' ? 'all time' : `over ${RANGE_LABEL[window]}`}</span>
      </p>
      {points.length >= 2 ? (
        <HistoryChart name="Followers" data={points} formatDate={formatDay} />
      ) : (
        <p className="text-muted">
          {points.length === 1 ? 'One reading in this window. A line needs two.' : 'No readings in this window.'}
        </p>
      )}
    </Section>
  );
}

function Posts({ account, posts, loading, handlers, onTrackPost, onLoadFullHistory, onSetTrackPosts }: {
  account: GrowthAccount;
  posts: GrowthPost[];
  loading: boolean;
  handlers: PostHandlers;
  onTrackPost: (url: string) => Promise<void>;
  onLoadFullHistory: (id: string) => Promise<void>;
  onSetTrackPosts: (id: string, trackPosts: boolean) => Promise<TrackPostsResult>;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const { busyId, setTrackPosts } = useTrackPosts(onSetTrackPosts);

  // Newest first. No publish time sinks: it is missing from the timeline, not oldest.
  const sorted = useMemo(
    () => [...posts].sort((a, b) => (Date.parse(b.postedAt ?? '') || 0) - (Date.parse(a.postedAt ?? '') || 0)),
    [posts],
  );
  const next = useMemo(() => soonestRefresh(posts), [posts]);

  return (
    <Section
      title={posts.length > 0 ? `Tracked posts (${posts.length})` : 'Tracked posts'}
      aside={next !== null && (
        <span className="text-xs text-muted">
          Next refresh <RefreshCountdown to={next} prefix="in " className="font-medium text-foreground" />
        </span>
      )}
    >
      <SwitchRow
        label="Find new posts automatically"
        description="Looks for this account’s new posts each night. Billed separately from followers."
        isSelected={account.trackPosts}
        isDisabled={busyId === account.id || !account.isActive}
        onChange={(on) => void setTrackPosts(account, on)}
      />
      {account.trackPosts && account.postsWindowSaturated && (
        <p className="flex items-start gap-2 text-warning">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          This account posts faster than one nightly read can see, so some posts are missed. Paste the ones that matter.
        </p>
      )}
      <TrackPostBar onTrack={onTrackPost} isDisabled={loading} />

      {loading && posts.length === 0 ? (
        <Skeleton className="h-40 w-full rounded-2xl" />
      ) : posts.length === 0 ? (
        <p className="text-muted">No posts from @{account.handle} are tracked yet.</p>
      ) : (
        <Accordion
          hideSeparator
          className="flex flex-col gap-2"
          expandedKeys={openId ? [openId] : []}
          onExpandedChange={(keys) => {
            const [id] = keys;
            setOpenId(id === undefined ? null : String(id));
            // Opens on the short history it has; the full one replaces it.
            if (id !== undefined) void onLoadFullHistory(String(id));
          }}
        >
          {sorted.map((post) => <PostCard key={post.id} post={post} isOpen={post.id === openId} handlers={handlers} />)}
        </Accordion>
      )}
    </Section>
  );
}

/** Latest values only, never charted: they are not in the imported history. */
function Facts({ account }: { account: GrowthAccount }) {
  const latest = account.latest;
  if (!latest) return null;
  const facts: Array<[string, number | undefined]> = account.platform === 'facebook'
    ? [['Page likes', latest.likes], ['Rating', latest.rating], ['Reviews', latest.ratingCount]]
    : [['Following', latest.following], ['Posts', latest.posts], ['Media', latest.media]];
  const known = facts.filter((f): f is [string, number] => f[1] !== undefined);
  if (known.length === 0) return null;

  return (
    <Section title="Also read last time">
      <dl className="grid grid-cols-3 gap-3">
        {known.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="font-medium tabular-nums">{label === 'Rating' ? value.toFixed(1) : formatCount(value)}</dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}
