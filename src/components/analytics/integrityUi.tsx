'use client';

import Link from 'next/link';
import { cn } from '@/lib/utils';
import { formatDayLabelWithWeekday } from '@/lib/salary/salaryDate';
import { formatDuration } from '@/lib/analytics/analyticsFormat';
import type { IntegrityFlag, IntegritySummary } from '@/lib/analytics/analyticsTypes';

/**
 * The integrity layer of Chatter Analytics — admin views only, display only.
 * Every sentence here describes what was measured, never a conclusion about
 * the person: a flag is a lead to look at, and the report shows the minutes
 * behind it (documentation/time-tracking.md §4b).
 */

const MINUTE = 60_000;

/** "Mon 6 Oct, Wed 8 Oct" — at most three, then "+N more". */
function dayList(days: string[]): string {
  if (days.length === 0) return '';
  const shown = days.slice(0, 3).map(formatDayLabelWithWeekday).join(', ');
  return days.length > 3 ? `${shown} +${days.length - 3} more` : shown;
}

/** One flag as a sentence. `withName` off for a single agent's report, where the name is the page. */
export function flagSentence(flag: IntegrityFlag, withName: boolean): string {
  const minutes = formatDuration((flag.minutes ?? 0) * MINUTE);
  const say = (named: string, bare: string) => (withName ? `${flag.name} ${named}` : bare);
  switch (flag.kind) {
    case 'regular-input':
      return say(`typed on a machine-regular beat for ${minutes}`, `Typed on a machine-regular beat for ${minutes}`);
    case 'modifier-only':
      return say(`pressed only modifier or filler keys for ${minutes}`, `Pressed only modifier or filler keys for ${minutes}`);
    case 'static-screen':
      return withName ? `${flag.name}’s screen was unchanged for ${minutes}` : `Screen unchanged for ${minutes}`;
    case 'input-permission':
      return say(
        'has not allowed Input Monitoring on their Mac — typing rhythm is only partly checked',
        'Input Monitoring not allowed on their Mac — typing rhythm is only partly checked',
      );
  }
}

export const SEVERITY_DOT = { high: 'bg-danger', medium: 'bg-warning' } as const;
const SEVERITY_LABEL = { high: 'High', medium: 'Medium' } as const;

/**
 * The ranked flag list: a dot per line, each line names its subject and offers its way
 * in, and the band states its own empty. Severity is the dot's hue *and* a
 * word for screen readers, never hue alone.
 */
export function FlagList({
  flags,
  withNames,
  hrefFor,
  cleanLine,
}: {
  flags: IntegrityFlag[];
  withNames: boolean;
  hrefFor?: (flag: IntegrityFlag) => string;
  /** The band's own empty, stated in full. */
  cleanLine: string;
}) {
  if (flags.length === 0) {
    return <p className="text-sm text-muted">{cleanLine}</p>;
  }
  return (
    <ul aria-label="Flags" className="flex flex-col gap-2">
        {flags.map((f, i) => {
          const days = dayList(f.days);
          const sentence = flagSentence(f, withNames);
          return (
            <li key={`${f.uid}-${f.kind}-${i}`} className="flex items-start gap-2 text-sm">
              <span className={cn('mt-[7px] inline-block size-1.5 shrink-0 rounded-full', SEVERITY_DOT[f.severity])} aria-hidden />
              <span className="sr-only">{SEVERITY_LABEL[f.severity]}:</span>
              <span className="min-w-0">
                {hrefFor ? (
                  <Link href={hrefFor(f)} prefetch={false} className="rounded-sm underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-focus">
                    {sentence}
                  </Link>
                ) : (
                  sentence
                )}
                {days && <span className="text-xs text-muted"> · {days}</span>}
              </span>
            </li>
          );
        })}
    </ul>
  );
}

/** "Monitored 6h 40m · 3 of 26 captures unchanged" — what the integrity numbers rest on. */
export function integrityBasis(integrity: IntegritySummary | null): string {
  if (!integrity) return 'Not monitored';
  const parts = [`Monitored ${formatDuration(integrity.monitoredMinutes * MINUTE)}`];
  if (integrity.comparedCaptures > 0) parts.push(`${integrity.unchangedCaptures} of ${integrity.comparedCaptures} captures unchanged`);
  return parts.join(' · ');
}
