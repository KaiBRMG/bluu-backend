import type { ReactNode } from 'react';
import { Check } from 'lucide-react';
import { Skeleton } from '@heroui/react';
import { cn } from '@/lib/utils';
import { URGENCY, type Urgency } from '../theme';

/**
 * The spine: the portal's time axis. Work is pinned to one vertical line in the
 * order it comes due, so "am I behind?" is answered by position before anything
 * is read.
 *
 * **Every mark is a shape and a colour, never colour alone.** Late is filled
 * with a halo, today is filled, soon is a ring with a dot, later is an empty
 * ring, undated is a small empty ring, done is a tick. Take the colour away and
 * the axis still reads.
 */

/** The rail's column. Every mark is centred in it, and the line runs down its middle. */
const RAIL = 'relative flex h-5 w-8 shrink-0 items-center justify-center';

export function SpineNode({ state, sealing = false }: { state: Urgency | 'done'; sealing?: boolean }) {
  const { text, fill } = state === 'done' ? { text: 'text-success', fill: 'bg-success' } : URGENCY[state];
  const filled = state === 'late' || state === 'today' || state === 'done';
  return (
    <span aria-hidden className={RAIL}>
      {state === 'late' && <span className={cn('absolute size-5 rounded-full opacity-25', fill)} />}
      {sealing && <span className="pf-ring absolute size-2.5 rounded-full bg-success" />}
      <span
        className={cn(
          'relative flex items-center justify-center rounded-full',
          state === 'undated' ? 'size-1.75' : state === 'done' ? 'size-3.5' : 'size-2.5',
          // An open node still needs an opaque centre, or the line shows through it.
          filled ? fill : cn('bg-background ring-[1.5px] ring-inset ring-current', text),
          sealing && 'pf-seal',
        )}
      >
        {state === 'done' && <Check className="size-2.5 text-success-foreground" strokeWidth={4} />}
        {state === 'soon' && <span className={cn('size-1 rounded-full', fill)} />}
      </span>
    </span>
  );
}

/** One day (or type) on the axis: a graduation, its heading, and the rows beneath it. */
export function SpineGroup({ label, sub, bucket, count, isToday = false, children }: {
  label: string;
  sub: string | null;
  bucket: Urgency;
  count: number;
  isToday?: boolean;
  children: ReactNode;
}) {
  const { text, fill } = URGENCY[bucket];
  const loud = bucket === 'late' || bucket === 'today';
  return (
    <li className="relative">
      {/* Starts below the heading's own mark, so the graduation crosses the line. */}
      <span aria-hidden className={cn('absolute bottom-0 left-4 top-5 w-px -translate-x-1/2', loud ? cn(fill, 'opacity-60') : 'bg-separator')} />
      <div className="flex items-center gap-2 pb-3">
        <span aria-hidden className={RAIL}>
          {isToday ? (
            <>
              {/* The one loop in the portal: it marks the present moment. */}
              <span className={cn('pf-now absolute size-4.5 rounded-full', fill)} />
              <span className={cn('relative size-2 rounded-full', fill)} />
            </>
          ) : <span className={cn('h-px w-3.5', loud ? fill : 'bg-muted')} />}
        </span>
        <h3 className={cn('flex min-w-0 items-baseline gap-2 text-sm font-semibold', loud && text)}>
          <span className="truncate">{label}</span>
          {sub && <span className="shrink-0 text-xs font-normal tabular-nums text-muted">{sub}</span>}
        </h3>
        <span className="ml-auto shrink-0 text-xs tabular-nums text-muted">
          {count}<span className="sr-only">{count === 1 ? ' item' : ' items'}</span>
        </span>
      </div>
      <ul className="relative">{children}</ul>
    </li>
  );
}

/** The axis ends in a finished mark, so "the list stopped" reads as "that is all of it". */
export function SpineEnd({ label }: { label: string }) {
  return (
    <li className="flex items-center gap-2">
      <SpineNode state="done" />
      <p className="text-xs tabular-nums text-muted">{label}</p>
    </li>
  );
}

/** Rows still loading, with the node, both lines and the measure where the real ones land. */
export function SpineSkeleton({ rows }: { rows: number }) {
  return (
    <ul aria-hidden>
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="flex items-start gap-2 pb-3">
          <span className={cn(RAIL, 'mt-3')}><span className="size-2.5 rounded-full bg-surface-secondary" /></span>
          <span className="flex flex-1 flex-col gap-2 px-3 py-2.5">
            <Skeleton className="h-3.5 rounded-lg" style={{ width: `${72 - i * 9}%` }} />
            <Skeleton className="h-2.5 w-2/5 rounded-lg" />
            <Skeleton className="h-[3px] w-full rounded-full" />
          </span>
        </li>
      ))}
    </ul>
  );
}
