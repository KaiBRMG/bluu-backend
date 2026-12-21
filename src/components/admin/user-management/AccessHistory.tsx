'use client';

import { useEffect, useState } from 'react';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import type { AdminGroup } from '@/hooks/useAdminUsers';
import type { AccessLogAction, AccessLogEntry } from '@/lib/accessLog';
import { STATUS_DOT } from '@/lib/campaignTracking';
import { getPageDef } from '@/lib/definitions';
import { cn } from '@/lib/utils';
import { formatDay, formatDayTime } from './accessFormat';

const pageNames = (ids: string[]) => ids.map((id) => getPageDef(id)?.title ?? id).join(', ');

function describe({ action, details }: AccessLogEntry, timezone: string, groups: AdminGroup[]): string {
  // A group deleted since falls back to its id.
  const group = groups.find((g) => g.id === details.group)?.name ?? details.group;
  const ends = details.endsAt ? `ends ${formatDay(Date.parse(details.endsAt), timezone)}` : 'no end date';
  switch (action) {
    case 'registered':
      return details.accountType === 'freelancer'
        ? `Added as a freelancer (${ends})`
        : `Added as an employee${details.group ? ` in ${group}` : ''}`;
    case 'end_date_changed':
      return details.endsAt ? `End date set: ${ends}` : 'End date removed';
    case 'converted':
      return `Converted to an employee in ${group}`;
    case 'revoked':
      return 'Access revoked';
    case 'expired':
      return 'Access ended on their end date';
    case 'archived':
      return 'Archived';
    case 'restored':
      return 'Access restored';
    case 'group_added':
      return `Added to ${group}`;
    case 'group_removed':
      return `Removed from ${group}`;
    case 'pages_changed':
      return [
        details.granted?.length ? `Given ${pageNames(details.granted)}` : '',
        details.removed?.length ? `Lost ${pageNames(details.removed)}` : '',
      ].filter(Boolean).join('. ');
    default:
      return 'Access changed';
  }
}

/**
 * Losing access is the fact an admin scans for, so it alone is coloured — from
 * the status vocabulary, never a fresh hue. Everything else is a neutral dot.
 */
const DOT: Partial<Record<AccessLogAction, string>> = {
  revoked: STATUS_DOT.Rejected,
  expired: STATUS_DOT.Rejected,
  archived: STATUS_DOT.Archived,
};

/**
 * Who changed this person's access, newest first, on one hairline. It fetches
 * when its section opens, and again when `refreshKey` changes — an edit made
 * while it is open should show up in it.
 */
export function AccessHistory({
  uid,
  groups,
  refreshKey,
}: {
  uid: string;
  groups: AdminGroup[];
  refreshKey?: string;
}) {
  const authFetch = useAuthFetch();
  const { timezone } = useViewerTimezone();
  const [entries, setEntries] = useState<AccessLogEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const data: { entries?: AccessLogEntry[] } = await authFetch(`/api/admin/users/${uid}/access-log`, {
          signal: controller.signal,
        });
        setEntries(data.entries ?? []);
        setFailed(false);
      } catch (err) {
        if (controller.signal.aborted) return;
        console.error('[AccessHistory] load failed:', err);
        setFailed(true);
      }
    })();
    return () => controller.abort();
  }, [authFetch, uid, attempt, refreshKey]);

  if (failed) {
    return (
      <div className="flex items-center gap-3 text-sm text-zinc-400">
        Couldn&apos;t load the history.
        <Button type="button" variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>
          Try again
        </Button>
      </div>
    );
  }
  if (!entries) {
    return (
      <div className="space-y-3 pl-5" aria-hidden="true">
        {[44, 36, 40].map((w) => (
          <div key={w} className="space-y-1.5">
            <Skeleton className="h-4" style={{ width: `${w * 4}px` }} />
            <Skeleton className="h-3 w-32" />
          </div>
        ))}
      </div>
    );
  }
  if (entries.length === 0) {
    return <p className="text-sm text-zinc-400">No changes recorded yet. History starts from December 2026.</p>;
  }
  return (
    <ol className="ml-[3px]">
      {entries.map((entry, i) => {
        const ms = Date.parse(entry.at);
        return (
          <li key={entry.id} className="relative pb-4 pl-5 last:pb-0">
            {i < entries.length - 1 && (
              <span aria-hidden="true" className="absolute top-3 bottom-0 left-0 w-px bg-white/[0.07]" />
            )}
            <span
              aria-hidden="true"
              className={cn(
                'absolute top-[7px] left-0 size-1.5 -translate-x-1/2 rounded-full',
                DOT[entry.action] ?? 'bg-white/45',
              )}
            />
            <p className="text-sm">{describe(entry, timezone, groups)}</p>
            <p className="mt-0.5 text-xs text-zinc-400">
              <time dateTime={entry.at} className="tabular-nums">
                {formatDayTime(ms, timezone)}
              </time>
              {' · '}
              {entry.actorName}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
