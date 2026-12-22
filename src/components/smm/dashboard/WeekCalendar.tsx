'use client';

import { useMemo } from 'react';
import {
  addDays, addWeeks, endOfWeek, format, isSameDay, isToday, startOfWeek,
} from 'date-fns';
import { ChevronLeftIcon, ChevronRightIcon, ListIcon, PlusIcon } from 'lucide-react';
import { Button, Skeleton } from '@heroui/react';
import { cn } from '@/lib/utils';
import type { SmmPost } from '@/types/firestore';

const WEEK_OPTS = { weekStartsOn: 1 as const }; // Monday-start weeks
const CAPTION_CAP = 60; // max caption chars on a calendar card before truncation

/** Truncate a caption to a fixed length so cards never overflow their column. */
function capCaption(caption: string): string {
  return caption.length > CAPTION_CAP ? `${caption.slice(0, CAPTION_CAP).trimEnd()}…` : caption;
}

/** Default card body: the (character-capped) caption. */
function CaptionBody({ post }: { post: SmmPost }) {
  if (!post.caption) return null;
  return <span className="text-xs text-muted line-clamp-2 break-words">{capCaption(post.caption)}</span>;
}

/**
 * A single scheduled post rendered as a card inside a day column. The body is
 * pluggable (`renderBody`) so the dashboard can show the caption while the admin
 * content schedule shows the poster's avatar. A 💰 marks posts submitted for a bonus.
 */
function PostCard({
  post,
  onClick,
  renderBody,
}: {
  post: SmmPost;
  onClick: () => void;
  renderBody: (post: SmmPost) => React.ReactNode;
}) {
  return (
    // eslint-disable-next-line no-restricted-syntax -- registered custom component: a card-shaped button
    <button
      type="button"
      onClick={onClick}
      className="w-full rounded-lg border border-border bg-surface-secondary px-2 py-1.5 text-left outline-none transition-colors hover:bg-default focus-visible:ring-2 focus-visible:ring-focus"
    >
      <span className="flex items-center gap-1">
        {post.bonusSubmission && (
          <span className="shrink-0 text-sm" role="img" title="Submitted for bonus" aria-label="Submitted for bonus">💰</span>
        )}
        <span className="min-w-0 flex-1 truncate text-xs font-semibold">{post.accountName}</span>
        {post.postDate && (
          <span className="shrink-0 text-xs tabular-nums text-muted">
            {format(new Date(post.postDate), 'HH:mm')}
          </span>
        )}
      </span>
      {renderBody(post)}
    </button>
  );
}

/**
 * Custom Monday–Sunday week grid linked to a content schedule.
 * Click a post card to open it; click empty space in a day to schedule one.
 */
export function WeekCalendar({
  posts,
  loading,
  anchorDate,
  onWeekChange,
  onPostClick,
  onDayClick,
  onShowAll,
  renderCardBody = (post) => <CaptionBody post={post} />,
}: {
  posts: SmmPost[];
  loading: boolean;
  anchorDate: Date;
  onWeekChange: (date: Date) => void;
  onPostClick: (post: SmmPost) => void;
  onDayClick?: (date: Date) => void; // omit to disable click-to-schedule (admin view)
  onShowAll?: () => void;            // omit to hide the "Show All Posts" button
  renderCardBody?: (post: SmmPost) => React.ReactNode;
}) {
  const weekStart = useMemo(() => startOfWeek(anchorDate, WEEK_OPTS), [anchorDate]);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart]);

  const postsByDay = useMemo(() => {
    const map = new Map<string, SmmPost[]>();
    for (const post of posts) {
      if (!post.postDate) continue;
      const key = format(new Date(post.postDate), 'yyyy-MM-dd');
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(post);
    }
    // Posts carry a time of day — a day column reads as a running order.
    for (const dayPosts of map.values()) {
      dayPosts.sort((a, b) => (a.postDate ?? '').localeCompare(b.postDate ?? ''));
    }
    return map;
  }, [posts]);

  const weekEnd = endOfWeek(weekStart, WEEK_OPTS);
  const rangeLabel = `${format(weekStart, 'MMM d')} – ${format(weekEnd, 'MMM d, yyyy')}`;

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-surface">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
        <Button variant="outline" size="sm" isIconOnly onPress={() => onWeekChange(addWeeks(weekStart, -1))} aria-label="Previous week">
          <ChevronLeftIcon className="size-4" />
        </Button>
        <Button variant="outline" size="sm" onPress={() => onWeekChange(new Date())}>Today</Button>
        <Button variant="outline" size="sm" isIconOnly onPress={() => onWeekChange(addWeeks(weekStart, 1))} aria-label="Next week">
          <ChevronRightIcon className="size-4" />
        </Button>
        <span className="ml-2 text-sm font-medium text-muted">{rangeLabel}</span>
        {onShowAll && (
          <Button variant="outline" size="sm" className="ml-auto" onPress={onShowAll}>
            <ListIcon className="size-4" />
            Show All Posts
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-px bg-border sm:grid-cols-7">
        {days.map(day => {
          const key = format(day, 'yyyy-MM-dd');
          const dayPosts = postsByDay.get(key) ?? [];
          return (
            <div key={key} className="flex min-h-36 min-w-0 flex-col bg-surface">
              <div className="flex items-center justify-between border-b border-border px-2 py-1.5 text-xs font-medium">
                <span className="text-muted">{format(day, 'EEE')}</span>
                <span className={cn(
                  'flex size-6 items-center justify-center rounded-full',
                  isToday(day) && 'bg-accent text-accent-foreground',
                )}>
                  {format(day, 'd')}
                </span>
              </div>
              <div className="flex flex-1 flex-col gap-1.5 p-1.5">
                {loading ? (
                  <Skeleton className="h-10 rounded-lg" />
                ) : (
                  dayPosts.map(post => (
                    <PostCard key={`${post.accountId}-${post.id}`} post={post} onClick={() => onPostClick(post)} renderBody={renderCardBody} />
                  ))
                )}
                {/* The rest of the column schedules a post on this day. */}
                {onDayClick && (
                  // eslint-disable-next-line no-restricted-syntax -- registered custom component: the empty part of a day column
                  <button
                    type="button"
                    onClick={() => onDayClick(day)}
                    aria-label={`Add post on ${format(day, 'PPP')}`}
                    className="flex min-h-8 flex-1 items-center justify-center rounded-lg text-muted outline-none hover:bg-default/50 focus-visible:ring-2 focus-visible:ring-focus"
                  >
                    <PlusIcon className="size-4 opacity-60" aria-hidden />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Helper for the parent page: the [start, end] range to query for a week. */
export function weekRange(anchor: Date): { start: Date; end: Date } {
  const start = startOfWeek(anchor, WEEK_OPTS);
  return { start, end: endOfWeek(anchor, WEEK_OPTS) };
}

export function sameWeek(a: Date, b: Date): boolean {
  return isSameDay(startOfWeek(a, WEEK_OPTS), startOfWeek(b, WEEK_OPTS));
}
