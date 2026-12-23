'use client';

import { useMemo, useState, type ReactNode } from 'react';
import {
  Bookmark, ChartNoAxesColumnIncreasing, Heart, MessageCircle, Quote, RefreshCw, Repeat2, type LucideIcon,
} from 'lucide-react';
import { Button, Chip, Link, toast } from '@heroui/react';
import { ConfirmDialog } from '@/components/states/ConfirmDialog';
import { PlainTable } from '@/components/tables/PlainTable';
import { formatCount, formatDelta } from '@/lib/growth/metrics';
import {
  MANUAL_SYNC_COOLDOWN_MS, METRIC_LABEL, historyKeys, metricValue, postDeltaFor,
  type PostMetric,
} from '@/lib/growth/postMetrics';
import type { GrowthPost } from '@/types/firestore';
import { trendClass } from './growthUi';
import { AnimatedCount, PostScheduleLine, useCooldownMinutes } from './postUi';

export interface PostHandlers {
  onSync: (id: string) => Promise<{ refreshedAlongside: number }>;
  onSetTracking: (id: string, isActive: boolean) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

/** In X's own order, with the marks it uses. */
export const METRIC_ICON: Record<PostMetric, LucideIcon> = {
  replies: MessageCircle,
  reposts: Repeat2,
  likes: Heart,
  quotes: Quote,
  views: ChartNoAxesColumnIncreasing,
  bookmarks: Bookmark,
};
const METRICS = Object.keys(METRIC_ICON) as PostMetric[];

/** `2026-12-22T14:00` (a reading's key, UTC) → "22 Dec, 16:00" */
export function formatReading(key: string): string {
  return new Date(`${key}:00Z`).toLocaleString('en-GB', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  });
}

/** A hand-started refresh, and how long until the next one is allowed. */
export function RefreshButton({ minutesLeft, pending, isDisabled, onPress }: {
  minutesLeft: number;
  pending: boolean;
  isDisabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Button
      size="sm"
      variant="secondary"
      isPending={pending}
      isDisabled={isDisabled || (minutesLeft > 0 && !pending)}
      onPress={onPress}
    >
      <RefreshCw className="size-3.5" aria-hidden />
      {pending ? 'Refreshing' : minutesLeft > 0 ? `Wait ${minutesLeft}m` : 'Refresh now'}
    </Button>
  );
}

/**
 * Everything about one post: its words, how current it is, every metric with
 * what it gained while tracked, and the log of readings behind the figures.
 * Shared by the post drawer and an opened card in the account drawer, so the two
 * cannot say different things about one post.
 */
export function PostDetail({ post, handlers, onDeleted, chart }: {
  post: GrowthPost;
  handlers: PostHandlers;
  onDeleted?: () => void;
  chart?: ReactNode;
}) {
  const [busy, setBusy] = useState<'sync' | 'tracking' | 'delete' | null>(null);
  const [confirming, setConfirming] = useState(false);
  const minutesLeft = useCooldownMinutes(post.lastManualSyncAt, MANUAL_SYNC_COOLDOWN_MS);
  const readings = useMemo(() => historyKeys(post.history).reverse(), [post.history]);

  /** Runs one action; says whether it worked. */
  const run = async (kind: 'sync' | 'tracking' | 'delete', action: () => Promise<string>, failed: string) => {
    setBusy(kind);
    try {
      toast.success(await action());
      return true;
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : failed);
      return false;
    } finally {
      setBusy(null);
    }
  };

  const sync = () => run('sync', async () => {
    const { refreshedAlongside: others } = await handlers.onSync(post.id);
    return others > 0
      ? `Refreshed this post, and ${others} other${others === 1 ? '' : 's'} on the same call.`
      : 'Refreshed this post.';
  }, 'Could not refresh that post.');

  const setTracking = (isActive: boolean) => run('tracking', async () => {
    await handlers.onSetTracking(post.id, isActive);
    return isActive ? 'Refreshing this post again.' : 'Stopped refreshing this post. Its history is kept.';
  }, 'Could not update that post.');

  const remove = async () => {
    const deleted = await run('delete', async () => {
      await handlers.onDelete(post.id);
      return 'Deleted that post and all of its history.';
    }, 'Could not delete that post.');
    setConfirming(false);
    if (deleted) onDeleted?.();
  };

  return (
    <div className="flex flex-col gap-5 text-sm text-foreground">
      <div className="flex flex-col gap-3">
        <p className="max-w-[65ch] whitespace-pre-wrap text-pretty leading-relaxed">
          {post.text || <span className="text-muted">This post has no text.</span>}
        </p>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
          {post.postedAt && (
            <span className="tabular-nums">
              Posted {new Date(post.postedAt).toLocaleString('en-GB', {
                day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
              })}
            </span>
          )}
          {post.media.length > 0 && (
            <Chip size="sm">{post.media.length} {post.media.length === 1 ? 'attachment' : 'attachments'}</Chip>
          )}
          {post.isQuote && <Chip size="sm">Quote post</Chip>}
          {post.isReply && <Chip size="sm">Reply</Chip>}
          {post.source === 'account' && <Chip size="sm">Found automatically</Chip>}
          <Link href={post.url} target="_blank" rel="noopener noreferrer" className="text-xs">
            View on X<Link.Icon />
          </Link>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <PostScheduleLine post={post} />
          <p className="text-xs text-muted">A refresh also reads the 19 posts that have waited longest.</p>
        </div>
        <RefreshButton minutesLeft={minutesLeft} pending={busy === 'sync'} isDisabled={busy !== null && busy !== 'sync'} onPress={() => void sync()} />
      </div>

      {chart}

      <div className="flex flex-col gap-2">
        <PlainTable aria-label="Each metric now, and what it gained since tracking began">
          <thead className="table__header">
            <tr>
              <th scope="col" className="table__column">Metric</th>
              <th scope="col" className="table__column text-right">Now</th>
              <th scope="col" className="table__column text-right">Since tracked</th>
            </tr>
          </thead>
          <tbody className="table__body">
            {METRICS.map((metric) => {
              const Icon = METRIC_ICON[metric];
              return (
                <MetricRow key={metric} post={post} metric={metric}>
                  <Icon className="size-3.5 shrink-0 text-muted" aria-hidden />
                  {METRIC_LABEL[metric]}
                </MetricRow>
              );
            })}
            <MetricRow post={post} metric="engagement"><span className="font-medium">Engagement</span></MetricRow>
          </tbody>
        </PlainTable>
        <p className="text-xs text-muted">
          Engagement is likes, reposts, replies and quotes. Views and bookmarks are not counted in it.
          {post.latest?.authorFollowers !== undefined && (
            <> @{post.authorHandle ?? 'unknown'} had {formatCount(post.latest.authorFollowers)} followers at the last refresh.</>
          )}
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <p className="flex items-baseline justify-between gap-2 font-medium">
          Engagement at each refresh
          <span className="text-xs font-normal tabular-nums text-muted">
            {readings.length} {readings.length === 1 ? 'refresh' : 'refreshes'}
            {post.readCount > readings.length && ` of ${post.readCount}`}
          </span>
        </p>
        {post.lastReadStatus === 'failed' && post.lastReadError && (
          <p className="text-xs text-danger-soft-foreground">Last refresh failed: {post.lastReadError}</p>
        )}
        {readings.length === 0 ? (
          <p className="text-xs text-muted">Nothing has been read yet.</p>
        ) : (
          <ol className="max-h-40 overflow-y-auto text-xs tabular-nums" tabIndex={0} aria-label="Engagement at each refresh">
            {readings.map((key) => {
              const reading = metricValue(post.history[key], 'engagement');
              return (
                <li key={key} className="flex justify-between gap-3 py-0.5">
                  <span className="text-muted">{formatReading(key)}</span>
                  <span>{reading === null ? '—' : formatCount(reading)}</span>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="tertiary" isPending={busy === 'tracking'} isDisabled={busy !== null && busy !== 'tracking'} onPress={() => void setTracking(!post.isActive)}>
          {post.isActive ? 'Stop refreshing' : 'Resume refreshing'}
        </Button>
        {!post.isActive && (
          <Button size="sm" variant="danger-soft" isDisabled={busy !== null} onPress={() => setConfirming(true)}>Delete</Button>
        )}
      </div>

      <ConfirmDialog
        open={confirming}
        title="Delete this post?"
        body="This removes the post and every engagement figure recorded for it. That history cannot be collected again. Left stopped, it costs nothing."
        cancelLabel="Keep it"
        confirmLabel="Delete permanently"
        pending={busy === 'delete'}
        onCancel={() => setConfirming(false)}
        onConfirm={() => void remove()}
      />
    </div>
  );
}

function MetricRow({ post, metric, children }: {
  post: GrowthPost;
  metric: PostMetric | 'engagement';
  children: ReactNode;
}) {
  const delta = postDeltaFor(post.history, metric);
  return (
    <tr className="table__row">
      <th scope="row" className="table__cell text-left font-normal">
        <span className="flex items-center gap-2">{children}</span>
      </th>
      <td className="table__cell text-right">
        <AnimatedCount value={post.latest ? metricValue(post.latest, metric) : null} subject={metric} />
      </td>
      <td className={`table__cell text-right tabular-nums ${trendClass(delta.change)}`}>
        {delta.change === null
          ? <span title={delta.points === 1 ? 'Only one refresh so far. A change needs two.' : 'Not reported yet'}>—</span>
          : formatDelta(delta.change)}
      </td>
    </tr>
  );
}
