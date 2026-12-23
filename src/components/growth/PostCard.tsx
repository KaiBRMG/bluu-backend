'use client';

import { memo } from 'react';
import { Accordion } from '@heroui/react';
import { Sparkline } from './Sparkline';
import { ReadProblemBadge, trendClass } from './growthUi';
import { METRIC_ICON, PostDetail, type PostHandlers } from './PostDetail';
import { AnimatedCount, RefreshStatePill, VelocityValue, postExcerpt } from './postUi';
import { formatCompact, formatCount, formatDelta, readProblemOf } from '@/lib/growth/metrics';
import {
  METRIC_LABEL, metricValue, postDeltaFor, ratePointsFor, velocityFor, type PostMetric,
} from '@/lib/growth/postMetrics';
import type { GrowthPost } from '@/types/firestore';

/** The five figures X puts under a post. `quotes` is in the opened card. */
const STRIP: PostMetric[] = ['replies', 'reposts', 'likes', 'views', 'bookmarks'];

/**
 * One tracked post in the account drawer; opened, its detail sits directly under
 * it, so the posts around it stay on screen to compare with.
 *
 * Everything is measured over the post's **whole tracked life**, not the follower
 * window: a post does most of its moving in its first two days.
 *
 * The line is the *rate*, from zero, not the running total. A total only ever
 * rises, so it has the same shape and the same colour on every post; the rate
 * shows whether this one is still moving.
 */
export const PostCard = memo(function PostCard({ post, isOpen, handlers }: {
  post: GrowthPost;
  isOpen: boolean;
  handlers: PostHandlers;
}) {
  const delta = postDeltaFor(post.history, 'engagement');
  const posted = post.postedAt
    ? new Date(post.postedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
    : 'Date unknown';

  return (
    <Accordion.Item id={post.id} className="overflow-hidden rounded-2xl bg-surface-secondary">
      <Accordion.Heading level={4}>
        <Accordion.Trigger className="min-w-0 items-start gap-3 font-normal">
          <span className="flex min-w-0 flex-1 flex-col gap-3">
            <span className="flex items-start gap-2.5">
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 font-medium">{postExcerpt(post.text, 180)}</span>
                <span className="text-xs tabular-nums text-muted">{posted}</span>
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1">
                {readProblemOf(post) === 'failed' && <ReadProblemBadge item={post} subject="post" />}
                <RefreshStatePill post={post} />
              </span>
            </span>

            {/* Fixed columns, so the five figures line up from card to card. */}
            <span className="grid grid-cols-5 gap-2 text-xs tabular-nums">
              {STRIP.map((metric) => {
                const Icon = METRIC_ICON[metric];
                const value = post.latest ? metricValue(post.latest, metric) : null;
                return (
                  <span
                    key={metric}
                    className="flex items-center gap-1.5"
                    title={`${METRIC_LABEL[metric]}: ${value === null ? 'not reported' : formatCount(value)}`}
                  >
                    <Icon className="size-3.5 shrink-0 text-muted" aria-hidden />
                    {value === null ? '—' : formatCompact(value)}
                    <span className="sr-only"> {METRIC_LABEL[metric]}</span>
                  </span>
                );
              })}
            </span>

            <span className="flex items-baseline justify-between gap-2">
              <span className="flex items-baseline gap-1.5">
                <AnimatedCount
                  value={post.latest ? metricValue(post.latest, 'engagement') : null}
                  subject="engagement"
                  className="text-xl font-semibold"
                />
                <span className="text-xs text-muted">engagement</span>
              </span>
              <span className="text-xs text-muted">
                <span className={`font-medium tabular-nums ${trendClass(delta.change)}`}>
                  {delta.change === null ? '—' : formatDelta(delta.change)}
                </span>{' '}
                since tracked
              </span>
            </span>

            <span className="flex items-center gap-3">
              <Sparkline
                points={ratePointsFor(post.history, 'engagement').map((p) => ({ date: p.t, value: p.value }))}
                width={640}
                height={32}
                zeroBased
                className="min-w-0 flex-1"
              />
              <VelocityValue velocity={velocityFor(post.history, 'engagement')} className="shrink-0 text-xs font-medium" />
            </span>
          </span>
          <Accordion.Indicator className="mt-1" />
        </Accordion.Trigger>
      </Accordion.Heading>
      <Accordion.Panel>
        <Accordion.Body>
          {/* Mounted only while open: it holds a clock, and there can be twenty of these. */}
          {isOpen && <PostDetail post={post} handlers={handlers} />}
        </Accordion.Body>
      </Accordion.Panel>
    </Accordion.Item>
  );
});
