'use client';

import { useEffect, useState } from 'react';

/**
 * A minute clock for the derivations that age ("idle for 24m", "uncovered from
 * now"). Once a minute, aligned to the minute — not the 1 Hz tick the docs warn
 * preempts navigation (CLAUDE.md, sidebar hang issue 2).
 */
export function useMinuteClock(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | undefined;
    const timeout = setTimeout(() => {
      setNow(Date.now());
      interval = setInterval(() => setNow(Date.now()), 60_000);
    }, 60_000 - (Date.now() % 60_000));
    return () => { clearTimeout(timeout); if (interval) clearInterval(interval); };
  }, []);
  return now;
}
