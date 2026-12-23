'use client';

import { memo, useEffect, useRef, useState } from 'react';
import { Chip } from '@heroui/react';
import { UserAvatar } from '@/components/people/UserAvatar';
import { cn } from '@/lib/utils';
import {
  STOPPED_HINT, STOPPED_SUMMARY, formatCount, readProblemOf,
} from '@/lib/growth/metrics';
import { ReadProblemBadge, trendClass } from './growthUi';
import {
  REFRESH_STATE_LABEL,
  ageHoursOf,
  formatAge,
  formatCountdown,
  formatVelocity,
  isFrozenRefreshAt,
  refreshStateFor,
  type PostVelocity,
  type RefreshState,
} from '@/lib/growth/postMetrics';
import type { GrowthPost } from '@/types/firestore';

/**
 * Shared marks for the post-analytics surfaces, and the two primitives that
 * carry this page's entire "live" story.
 *
 * ═══ WHAT IS ALLOWED TO MOVE, AND WHY ═══
 *
 * Readings arrive every 6, 12 or 24 hours. The page must still feel like an
 * instrument rather than a printout, and the honest way to do that is to animate
 * only what is genuinely true between readings:
 *
 *  1. **Time.** `nextRefreshAt` is a timestamp the server has already committed
 *     to, so counting down to it is a fact that stays true with no new
 *     information. `RefreshCountdown` is the page's pulse.
 *  2. **The distance between two measured readings.** When a sync lands,
 *     `AnimatedCount` tweens from the previous *observed* value to the new
 *     *observed* value. Both endpoints were measured; the motion is a transition
 *     between two facts, not an invention of the values in between.
 *
 * What is banned, permanently: extrapolating a counter forward from a velocity
 * to make numbers tick while nothing is being read. Engagement velocity decays
 * sharply, so the projection overshoots and the next real reading lands as a
 * visible drop — a page that appears to lose data. It would also make a
 * screenshot of a fabricated number indistinguishable from a measured one, on a
 * surface people quote from. See `postMetrics.ts`.
 */

// ─── Ticking, without re-rendering the page ──────────────────────────

/**
 * The time, refreshed every 30 seconds, for "4h ago" strings and cooldowns.
 *
 * 30 seconds, not one: this **is** a React state update, and a per-second one
 * anywhere on the page can preempt a navigation (CLAUDE.md, sidebar issue #2).
 */
export function useSlowNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** Minutes until a manual refresh is allowed again; 0 when it is. The server owns the rule. */
export function useCooldownMinutes(lastAt: string | null | undefined, windowMs: number): number {
  const now = useSlowNow();
  if (!lastAt) return 0;
  // `now` can be up to 30s behind a refresh that has just landed.
  const left = Math.min(windowMs, windowMs - (now - Date.parse(lastAt)));
  return Math.max(0, Math.ceil(left / 60_000));
}

/**
 * A one-second countdown to the next reading that **never re-renders React**.
 *
 * The interval writes `textContent` straight to the node, which is the fix
 * CLAUDE.md prescribes for the 1 Hz `TimeTrackingContext` tick and for the same
 * reason: React interrupts pending transitions per-root, so a per-second state
 * update anywhere on the page can preempt a navigation no matter where it sits
 * in the tree. A ticking clock must not be able to make the sidebar feel stuck.
 */
export const RefreshCountdown = memo(function RefreshCountdown({
  to,
  className,
  prefix = '',
}: {
  to: string | number | null;
  className?: string;
  prefix?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const frozen = typeof to === 'string' && isFrozenRefreshAt(to);
  const target = to === null || frozen
    ? null
    : typeof to === 'number' ? to : Date.parse(to);

  useEffect(() => {
    if (target === null || !Number.isFinite(target)) return;

    const paint = () => {
      if (ref.current) ref.current.textContent = prefix + formatCountdown(target - Date.now());
    };
    paint();
    const id = setInterval(paint, 1000);
    return () => clearInterval(id);
  }, [target, prefix]);

  if (frozen) return <span className={cn('text-muted', className)}>no more refreshes</span>;
  if (target === null || !Number.isFinite(target)) {
    return <span className={cn('text-muted', className)}>not scheduled</span>;
  }

  // Rendered with a placeholder rather than the real remaining time, because
  // reading the clock during render is impure: the server and the first client
  // paint would disagree and React would report a hydration mismatch. The effect
  // above fills it on the frame after mount. It is a placeholder rather than an
  // empty node so the line does not collapse and reflow for that one frame.
  return (
    <span ref={ref} className={cn('tabular-nums', className)}>
      {prefix}&hellip;
    </span>
  );
});

/**
 * A number that tweens when it changes and is otherwise perfectly still.
 *
 * Like the countdown, the animation is written to the DOM rather than run
 * through state — 40 frames of `setState` per changed cell would be the same
 * transition-interrupting hazard, multiplied by every row in the table.
 *
 * The first render never animates: arriving data is not a change, and a table
 * that counts up from zero on load is the fake-liveness move this page exists to
 * avoid.
 *
 * Neither does a change of `subject`. The tween only means something when both
 * endpoints measure the SAME thing — switching the table from views to likes
 * replaces 48,201 with 961, and animating that would draw a collapse that never
 * happened. Pass whatever identifies the quantity (the metric, the post id) and
 * a change to it snaps instead of tweening.
 */
export const AnimatedCount = memo(function AnimatedCount({
  value,
  subject,
  className,
}: {
  value: number | null;
  subject?: string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const previous = useRef<number | null>(value);
  const previousSubject = useRef<string | undefined>(subject);

  useEffect(() => {
    const node = ref.current;
    const from = previous.current;
    const sameSubject = previousSubject.current === subject;
    previous.current = value;
    previousSubject.current = subject;

    if (!node || value === null) return;
    if (from === null || from === value || !sameSubject) {
      node.textContent = formatCount(value);
      return;
    }

    const reduced = typeof window !== 'undefined'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      node.textContent = formatCount(value);
      return;
    }

    const start = performance.now();
    const duration = 520;
    let raf = 0;

    const step = (at: number) => {
      const t = Math.min(1, (at - start) / duration);
      // ease-out-quart: the house curve. No bounce, no elastic.
      const eased = 1 - Math.pow(1 - t, 4);
      node.textContent = formatCount(Math.round(from + (value - from) * eased));
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, subject]);

  if (value === null) return <span className={cn('text-muted', className)}>—</span>;
  return (
    <span ref={ref} className={cn('tabular-nums', className)}>
      {formatCount(value)}
    </span>
  );
});

// ─── Identity ────────────────────────────────────────────────────────

/** The author's picture, seeded from the handle so it matches the account's own avatar. */
export function PostAuthorAvatar({ post, className }: {
  post: Pick<GrowthPost, 'authorHandle' | 'authorProfilePictureUrl'>;
  className?: string;
}) {
  return (
    <UserAvatar
      name={post.authorHandle || 'Post'}
      photoURL={post.authorProfilePictureUrl}
      className={cn('size-6 shrink-0 text-[10px]', className)}
    />
  );
}

/**
 * The post's own words, collapsed to one line.
 *
 * Newlines become spaces rather than being preserved: a table row is one line
 * tall, and a post whose first line is an emoji would otherwise render as an
 * empty cell with the actual content clipped below it.
 */
export function postExcerpt(text: string, max = 120): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (!flat) return 'No text';
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

// ─── State marks ─────────────────────────────────────────────────────

const LADDER_LABEL: Record<RefreshState, string> = {
  live: 'Live',
  hourly: '12h',
  daily: 'Daily',
  weekly: 'Weekly',
  frozen: 'Frozen',
};

/**
 * Where a post sits on the refresh ladder. Only `live` is coloured: it is the
 * one rung where the numbers still move fast enough to come back for.
 *
 * "Not refreshing" (switched off by a person) and "Stopped" (the schedule gave
 * up) are different states and never share a word.
 */
export function RefreshStatePill({ post }: { post: GrowthPost }) {
  if (!post.isActive) return <Chip size="sm">Not refreshing</Chip>;
  if (readProblemOf(post) === 'stopped') return <ReadProblemBadge item={post} subject="post" />;

  const state = refreshStateFor(ageHoursOf(post.postedAt));
  return (
    <Chip size="sm" color={state === 'live' ? 'accent' : 'default'} variant="soft" title={REFRESH_STATE_LABEL[state]}>
      {LADDER_LABEL[state]}
    </Chip>
  );
}

/** When a post was last read and when it is read next. */
export function PostScheduleLine({ post }: { post: GrowthPost }) {
  const stopped = readProblemOf(post) === 'stopped';
  return (
    <div className="min-w-0">
      <p className="text-sm">
        {stopped ? STOPPED_SUMMARY : post.isActive ? (
          <>Next refresh <RefreshCountdown to={post.nextRefreshAt} prefix="in " className="font-medium" /></>
        ) : 'No further refreshes scheduled'}
      </p>
      <p className="text-xs text-muted">Refreshed <ReadFreshness post={post} /></p>
      {stopped && <p className="text-xs text-muted">{STOPPED_HINT}</p>}
    </div>
  );
}

/** When this post's numbers were taken. Loud only when the last read failed. */
export function ReadFreshness({ post }: {
  post: Pick<GrowthPost, 'lastReadAt' | 'lastReadStatus' | 'lastReadError'>;
}) {
  const now = useSlowNow();

  if (post.lastReadStatus === 'failed') {
    return (
      <span className="text-xs text-danger-soft-foreground" title={post.lastReadError ?? undefined}>
        Refresh failed
        {post.lastReadError && <span className="sr-only">: {post.lastReadError}</span>}
      </span>
    );
  }
  if (!post.lastReadAt) return <span className="text-xs text-muted">First refresh soon</span>;
  return (
    <span className="text-xs tabular-nums text-muted">
      {formatAge(post.lastReadAt, new Date(now))}
    </span>
  );
}

/** A measured rate. `null` (fewer than two readings) is a dash, never a zero. */
export function VelocityValue({ velocity, className }: { velocity: PostVelocity | null; className?: string }) {
  if (!velocity) {
    return (
      <span className={cn('tabular-nums text-muted', className)} title="A rate needs two refreshes. There is only one so far.">
        —
      </span>
    );
  }
  const span = velocity.hours < 1
    ? `${Math.round(velocity.hours * 60)} minutes`
    : `${velocity.hours.toFixed(1)} hours`;
  return (
    <span
      className={cn('tabular-nums', trendClass(velocity.change), className)}
      title={`Measured over the ${span} between the last two refreshes`}
    >
      {formatVelocity(velocity.perDay)}
    </span>
  );
}
