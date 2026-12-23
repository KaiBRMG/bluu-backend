'use client';

import { useLayoutEffect, useRef } from 'react';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { Skeleton } from '@heroui/react';
import { useUserData } from '@/hooks/useUserData';
import { useTimerStatus } from '@/contexts/TimeTrackingContext';
import { STATE_CONFIG } from '@/lib/stateColors';
import { anchorSeconds, formatHms } from './headerTimerMath';

/**
 * The shift timer: state icon, state word and time, so state is never colour
 * alone (REDESIGN.md §4.2).
 *
 * The once-a-second update stays INSIDE this component, written to the DOM from
 * an interval, and it reads only the anchor — never `elapsedSeconds`. That is
 * what keeps the header from re-rendering at 1 Hz and pre-empting navigation
 * transitions (CLAUDE.md known issue 2).
 *
 * A real `<a href>`, not a router.push button: NavigationWatchdog only observes
 * anchor clicks. `prefetch={false}` — persistent chrome (rule 9i). Hidden for
 * people without the Time Tracking page.
 */
export default function HeaderTimer() {
  const { userData } = useUserData();
  const { anchor, isHydrating } = useTimerStatus();
  const clockRef = useRef<HTMLSpanElement>(null);

  const visible = !!userData?.permittedPageIds?.includes('time-tracking');
  const ticking = !!anchor && anchor.mode !== 'frozen';
  // Layout effect: the first write lands before paint, so the clock is never
  // empty. The span has no React children on purpose — this is its only writer.
  // `visible` is a dependency because the span only mounts once the user doc has
  // arrived, which can be after the anchor (a frozen clock would stay blank).
  useLayoutEffect(() => {
    if (!anchor || !visible) return;
    const write = () => {
      if (clockRef.current) clockRef.current.textContent = formatHms(anchorSeconds(anchor, Date.now()));
    };
    write();
    if (!ticking) return;
    const id = setInterval(write, 1000);
    return () => clearInterval(id);
  }, [anchor, ticking, visible, isHydrating]);

  if (!visible) return null;
  if (isHydrating && !anchor) return <Skeleton className="h-8 w-40 shrink-0 rounded-full" aria-label="Loading your shift" />;

  const config = STATE_CONFIG[anchor ? anchor.state : 'clocked-out'];
  const { Icon } = config;

  return (
    <Link
      href="/applications/time-tracking"
      prefetch={false}
      aria-label={anchor ? `${config.label}, open Time Tracking` : 'Clocked out, open Time Tracking'}
      className="inline-flex h-8 shrink-0 items-center gap-2 rounded-full bg-fill px-3 text-sm outline-none transition-colors hover:bg-fill-hover focus-visible:ring-2 focus-visible:ring-focus"
    >
      <Icon style={{ color: config.color, width: 16, height: 16, flexShrink: 0 }} aria-hidden />
      <span className="font-medium">{config.label}</span>
      {anchor ? (
        <span ref={clockRef} className="font-mono tabular-nums text-muted" aria-hidden />
      ) : null}
      <ArrowUpRight className="size-3.5 shrink-0 text-muted" aria-hidden />
    </Link>
  );
}
