'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Button, Card, Skeleton } from '@heroui/react';
import { formatMoney, skipReasons } from '@/components/disputes/disputeStatus';
import { DisputeScope, OVERTURN_COPY, Person, ReasonForm } from '@/components/disputes/disputeUi';
import { LoadError } from '@/components/states/LoadError';
import { useDisputesData } from '@/hooks/useDisputesData';
import { addDays, formatDayLabelWithWeekday } from '@/lib/salary/salaryDate';
import { formatRelative, formatSaleDateTime, localDayKey, pluralise } from '@/lib/salary/salaryFormat';
import { cn } from '@/lib/utils';
import type { DisputeDocument } from '@/types/firestore';

/**
 * CA Admin → Sales: what disputes moved, newest approval first, over the server's
 * window whatever period the ledger below is on. The agent holding a sale
 * approves a claim on it, so the admin's question is "what just moved, and was
 * it right?".
 *
 * - **One row per claim**: the move itself, who approved it, and the filer's
 *   argument in full, because that is the basis of the decision being checked.
 * - **Overturn asks for its reason in place**, and needs one: it takes back money
 *   an agent was told they have.
 * - **An overturned claim stays**, struck through and saying who and why, so a
 *   second admin can see where a move they remember went.
 * - **It never pages.** Past the newest rows, a link puts the ledger on its
 *   Disputed view for the same days.
 */
export function DisputeMovesFeed({ timezone, refreshKey, onOpen, onOverturn, onShowAll }: {
  timezone: string;
  /** Bumped by the page after any write that could change a move. */
  refreshKey: number;
  onOpen: (dispute: DisputeDocument) => void;
  /** Resolves once the overturn lands; throws (after toasting) on failure. */
  onOverturn: (dispute: DisputeDocument, reason: string) => Promise<void>;
  /** Put the ledger on its Disputed view for the same window. */
  onShowAll: (windowDays: number) => void;
}) {
  const { fetchMoved } = useDisputesData();
  const [disputes, setDisputes] = useState<DisputeDocument[]>([]);
  const [total, setTotal] = useState(0);
  // The window and row count are the server's (`/api/disputes`, admin-moved).
  const [windowDays, setWindowDays] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  /** Bumped by Retry; the page's `refreshKey` covers every other refetch. */
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetchMoved()
      .then(result => {
        if (cancelled) return;
        setDisputes(result.disputes);
        setTotal(result.total);
        setWindowDays(result.windowDays);
        setError(false);
      })
      .catch(err => {
        if (cancelled) return;
        // A failed read is a state, never an empty feed (ca-salary.md §6).
        console.error('[DisputeMovesFeed] load failed:', err);
        setError(true);
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [fetchMoved, refreshKey, retryKey]);

  const days = useMemo(() => groupByDay(disputes, timezone), [disputes, timezone]);
  const more = total - disputes.length;

  let body;
  if (loading) body = <FeedSkeleton />;
  else if (error) {
    body = (
      <LoadError
        message="What disputes moved could not be read."
        onRetry={() => {
          setError(false);
          setLoading(true);
          setRetryKey(k => k + 1);
        }}
      />
    );
  } else if (disputes.length === 0) {
    body = <p className="text-sm text-muted">Nothing has moved by dispute in the last {windowDays} days.</p>;
  } else {
    body = (
      <>
        <ol className="flex flex-col gap-4">
          {days.map(day => (
            <li key={day.key}>
              <h4 className="text-xs text-muted">{day.label}</h4>
              <ul className="divide-y divide-separator">
                {day.disputes.map(d => <MovedRow key={d.id} dispute={d} timezone={timezone} onOpen={onOpen} onOverturn={onOverturn} />)}
              </ul>
            </li>
          ))}
        </ol>
        {more > 0 && windowDays && (
          <Button size="sm" variant="ghost" className="-ml-3 self-start" onPress={() => onShowAll(windowDays)}>
            Show {pluralise(more, 'more claim')} in the ledger <ArrowRight className="size-4" aria-hidden />
          </Button>
        )}
      </>
    );
  }

  return (
    <Card role="region" aria-labelledby="moved-by-dispute">
      <div>
        <h3 id="moved-by-dispute" className="text-base font-medium">Moved by dispute</h3>
        <p className="text-sm tabular-nums text-muted">
          {!loading && !error && total > 0
            ? `${pluralise(total, 'claim')} approved in the last ${windowDays} days, whatever period is chosen above`
            : 'Claims approved recently, whatever period is chosen above'}
        </p>
      </div>
      {body}
    </Card>
  );
}

function MovedRow({ dispute: d, timezone, onOpen, onOverturn }: {
  dispute: DisputeDocument;
  timezone: string;
  onOpen: (dispute: DisputeDocument) => void;
  onOverturn: (dispute: DisputeDocument, reason: string) => Promise<void>;
}) {
  const [overturning, setOverturning] = useState(false);

  const overturned = Boolean(d.overturnedAt) || d.AdminApproval === 'Rejected';
  const skipped = d.transferResult?.skipped ?? [];
  const moved = d.transferResult?.transferred.length ?? (d.version === 2 ? d.sales.length : 1);
  const reverted = d.untransfers.length;
  const money = formatMoney(d.saleAmount);
  const filer = d.createdByName || 'a former agent';

  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-1 basis-80 flex-wrap items-center gap-x-3 gap-y-1.5">
          <span className={cn('text-sm font-semibold tabular-nums', overturned && 'text-muted line-through')}>{money}</span>
          <DisputeScope dispute={d} />
          {/* The move itself: off the holder, onto the filer. */}
          <span className="inline-flex min-w-0 items-center gap-2">
            <Person name={d.assignedToName} photoURL={d.assignedToPhotoURL} none="Unassigned" />
            <ArrowRight className="size-4 shrink-0 text-muted" aria-hidden />
            <span className="sr-only">moved to</span>
            <Person name={d.createdByName} photoURL={d.createdByPhotoURL} />
          </span>
        </div>
        <p className="text-xs text-muted">
          {approvedByLine(d)}
          {d.approvedAt && (
            <>, <time dateTime={d.approvedAt} title={`${formatSaleDateTime(d.approvedAt, timezone)} · ${timezone}`} className="tabular-nums">{formatRelative(d.approvedAt)}</time></>
          )}
        </p>
        <div className="flex shrink-0 gap-2">
          <Button size="sm" variant="ghost" aria-label={`Open the ${money} dispute ${filer} filed`} onPress={() => onOpen(d)}>Open</Button>
          {!overturned && (
            <Button size="sm" variant="danger-soft" isDisabled={overturning} aria-label={`Overturn the ${money} move to ${filer}`} onPress={() => setOverturning(true)}>Overturn</Button>
          )}
        </div>
      </div>

      {d.Comment && <p className="max-w-prose whitespace-pre-wrap text-sm text-muted [overflow-wrap:anywhere]">{d.Comment}</p>}

      {overturned ? (
        <p className="text-sm text-danger-soft-foreground">
          Overturned{d.overturnedByName && ` by ${d.overturnedByName}`}
          {d.overturnedAt && `, ${formatRelative(d.overturnedAt)}`}
          {d.overturnReason && `: “${d.overturnReason}”`}
        </p>
      ) : (skipped.length > 0 || reverted > 0) && (
        <p className="text-sm text-warning">
          {pluralise(moved, 'sale')} moved
          {skipped.length > 0 && ` · ${skipped.length} not moved: ${skipReasons(skipped)}`}
          {reverted > 0 && ` · ${reverted} reverted since`}
        </p>
      )}

      {overturning && !overturned && (
        <div className="rounded-2xl bg-surface-secondary p-3">
          <ReasonForm
            copy={OVERTURN_COPY}
            onCancel={() => setOverturning(false)}
            onConfirm={async reason => {
              await onOverturn(d, reason ?? '');
              setOverturning(false);
            }}
          />
        </div>
      )}
    </li>
  );
}

/** "Approved by Marcus" — the holder, normally; an admin is named as one. */
function approvedByLine(d: DisputeDocument): string {
  if (d.approvedVia === 'ca') return `Approved by ${d.approvedByName || d.assignedToName || 'the holder'}`;
  if (d.approvedVia === 'admin') return `Approved by ${d.approvedByName || 'an admin'} (admin)`;
  // Approved before who-approved was recorded.
  return 'Approved';
}

function groupByDay(disputes: DisputeDocument[], timezone: string) {
  const today = localDayKey(Date.now(), timezone);
  const yesterday = addDays(today, -1);
  const groups: Array<{ key: string; label: string; disputes: DisputeDocument[] }> = [];
  for (const d of disputes) {
    const at = d.approvedAt ?? d.resolvedAt ?? d.createdAt;
    const key = at ? localDayKey(Date.parse(at), timezone) : 'unknown';
    let group = groups.find(g => g.key === key);
    if (!group) {
      const label = key === today ? 'Today' : key === yesterday ? 'Yesterday' : at ? formatDayLabelWithWeekday(key) : 'Earlier';
      group = { key, label, disputes: [] };
      groups.push(group);
    }
    group.disputes.push(d);
  }
  return groups;
}

function FeedSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading what disputes moved">
      {[0, 1].map(i => (
        <div key={i} className="flex flex-col gap-2">
          <Skeleton className="h-6 w-80 max-w-full rounded-lg" />
          <Skeleton className="h-5 w-md max-w-full rounded-lg" />
        </div>
      ))}
    </div>
  );
}
