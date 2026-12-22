'use client';

import { useLayoutEffect, useRef } from 'react';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { useUserData } from '@/hooks/useUserData';
import { useTimerStatus } from '@/contexts/TimeTrackingContext';
import { STATE_CONFIG } from '@/lib/stateColors';
import { anchorSeconds, formatClock } from './headerTimerMath';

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
  const { anchor } = useTimerStatus();
  const clockRef = useRef<HTMLSpanElement>(null);

  const ticking = !!anchor && anchor.mode !== 'frozen';
  // Layout effect: the first write lands before paint, so the clock is never
  // empty. The span has no React children on purpose — this is its only writer.
  useLayoutEffect(() => {
    if (!anchor) return;
    const write = () => {
      if (clockRef.current) clockRef.current.textContent = formatClock(anchorSeconds(anchor, Date.now()));
    };
    write();
    if (!ticking) return;
    const id = setInterval(write, 1000);
    return () => clearInterval(id);
  }, [anchor, ticking]);

  if (!userData?.permittedPageIds?.includes('time-tracking')) return null;

  const config = STATE_CONFIG[anchor ? anchor.state : 'clocked-out'];
  const { Icon } = config;
  const isBreak = anchor?.state === 'on-break';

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
      {anchor ? <span className="sr-only">{isBreak ? 'break time remaining' : 'time on the clock'}</span> : null}
      <ArrowUpRight className="size-3.5 shrink-0 text-muted" aria-hidden />
    </Link>
  );
}
