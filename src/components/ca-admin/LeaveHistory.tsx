'use client';

import { useMemo, useState } from 'react';
import { ArrowRight, CalendarCheck, SearchX } from 'lucide-react';
import { Button, Chip, Skeleton } from '@heroui/react';
import { OptionSelect } from '@/components/filters/OptionSelect';
import { PersonPicker } from '@/components/people/PersonPicker';
import { UserAvatar } from '@/components/people/UserAvatar';
import { LoadError } from '@/components/states/LoadError';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { useLeaveHistory, type LeaveHistoryEvent, type LeaveHistoryRow } from '@/hooks/useLeaveHistory';
import { formatDayLabelWithWeekday, toDayKey } from '@/lib/salary/salaryDate';
import { formatLeavePeriod, STANDING_PERIOD } from '@/lib/leave/leaveBalance';
import { formatRelative, pluralise } from '@/lib/salary/salaryFormat';

/**
 * Coverage → History: every leave request that reached an outcome, and what it
 * did to the agent's balance.
 *
 * Each row states the balance either side of every step the request took
 * (`4 → 3` when it was requested, `3 → 4` when it was denied), read from
 * `leave-ledger` (see `leaveLedger.ts`). Two kinds of gap are stated rather than
 * hidden:
 *
 * - a request decided before the ledger existed has no trail, and says so;
 * - before 2026-10-10 a month's finalisation reset balances, and hand edits
 *   moved them, without an entry. Since then balances are derived per period
 *   and every admin change is its own `Adjusted` row, so the trail is complete
 *   from that date. The footnote says so once.
 */

type Outcome = LeaveHistoryRow['outcome'];

const OUTCOME: Record<Outcome, { label: string; color: 'success' | 'danger' | 'default' }> = {
  approved: { label: 'Approved', color: 'success' },
  denied: { label: 'Denied', color: 'danger' },
  withdrawn: { label: 'Withdrawn', color: 'default' },
  adjusted: { label: 'Adjusted', color: 'default' },
};

const ACTION_LABEL: Record<LeaveHistoryEvent['action'], string> = {
  requested: 'requested',
  approved: 'approved',
  denied: 'denied',
  withdrawn: 'withdrawn',
  adjusted: 'adjusted',
  allotment: 'allowance changed',
};

const ALL = 'all';
const OUTCOME_OPTIONS = [
  { value: ALL, label: 'All outcomes' },
  ...Object.entries(OUTCOME).map(([value, { label }]) => ({ value, label })),
];

export function LeaveHistory() {
  const { rows, loading, error, refetch } = useLeaveHistory();
  const [agent, setAgent] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<string>(ALL);

  const agents = useMemo(() => {
    const byId = new Map(rows.map(row => [row.userId, { uid: row.userId, displayName: row.displayName ?? 'Unknown user', photoURL: row.photoURL }]));
    return [...byId.values()].sort((a, b) => a.displayName.localeCompare(b.displayName));
  }, [rows]);

  if (loading) {
    return (
      <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading leave history">
        <Skeleton className="h-10 w-96 rounded-xl" />
        {[0, 1, 2].map(i => <Skeleton key={i} className="h-28 rounded-2xl" />)}
      </div>
    );
  }
  if (error) return <LoadError message={error} onRetry={refetch} />;
  if (rows.length === 0) {
    return <PageEmptyState icon={CalendarCheck} title="No leave has been decided yet" description="Requests land here once they are approved, denied or withdrawn." />;
  }

  const visible = rows.filter(row => (!agent || row.userId === agent) && (outcome === ALL || row.outcome === outcome));
  const filtered = agent !== null || outcome !== ALL;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <PersonPicker
          selectionMode="single" label="Agent" placeholder="All agents" className="w-56"
          people={agents} value={agent} onChange={setAgent}
        />
        <OptionSelect aria-label="Outcome" variant="primary" className="w-44" value={outcome} options={OUTCOME_OPTIONS} onChange={setOutcome} />
        <span className="text-xs tabular-nums text-muted">
          {filtered ? `${visible.length} of ${rows.length}` : pluralise(rows.length, 'entry', 'entries')}
        </span>
      </div>

      {visible.length === 0 ? (
        <PageEmptyState
          icon={SearchX} title="Nothing matches these filters"
          action={<Button variant="secondary" onPress={() => { setAgent(null); setOutcome(ALL); }}>Clear filters</Button>}
        />
      ) : (
        <ul className="flex flex-col gap-2">
          {visible.map(row => <HistoryRow key={row.leaveId} row={row} />)}
        </ul>
      )}

      <p className="max-w-prose text-xs text-muted">
        Each balance is the days left in the month the leave was requested in (unpaid) or the year of the shift
        (paid). Every request, adjustment and allowance change since 10 Oct 2026 is listed. Before that, month-end
        resets and hand edits were not recorded.
      </p>
    </div>
  );
}

function HistoryRow({ row }: { row: LeaveHistoryRow }) {
  const name = row.displayName ?? 'Unknown user';
  const { label, color } = OUTCOME[row.outcome];
  return (
    <li className="flex items-start gap-3 rounded-2xl bg-surface p-4">
      <UserAvatar name={name} photoURL={row.photoURL} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-sm"><span className="font-medium">{name}</span> <span className="text-muted">· {row.leaveType} leave</span></p>
        <p className="text-xs text-muted">{whenLabel(row)} · {describeOutcome(row)}</p>
        {row.reason && <p className="max-w-prose whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{row.reason}</p>}
        <BalanceTrail row={row} />
      </div>
      <Chip size="sm" variant="soft" color={color} className="shrink-0">{label}</Chip>
    </li>
  );
}

/** The date a request was for, or the period an admin change applied to. */
function whenLabel(row: LeaveHistoryRow): string {
  if (row.outcome !== 'adjusted') return formatDayLabelWithWeekday(toDayKey(row.occurrenceStart));
  if (row.period === STANDING_PERIOD) return 'Standing allowance';
  return row.period ? formatLeavePeriod(row.period) : 'Unknown period';
}

function describeOutcome(row: LeaveHistoryRow): string {
  const when = row.decidedAt ? formatRelative(row.decidedAt) : 'at an unknown time';
  const by = row.decidedByName ? ` by ${row.decidedByName}` : '';
  if (row.outcome === 'adjusted') return `changed ${when}${by}`;
  if (row.outcome === 'withdrawn') {
    const from = row.withdrawnFrom && row.withdrawnFrom !== 'pending' ? ` after it was ${row.withdrawnFrom}` : ' before a decision';
    return `withdrawn ${when}${from}`;
  }
  return `${row.outcome} ${when}${by}`;
}

/**
 * The balance either side of each step, e.g. `Unpaid days left in October: 4 → 3
 * requested · 3 → 4 denied`. A step that moved nothing says so rather than
 * printing `3 → 3`, which reads as a typo.
 */
function BalanceTrail({ row }: { row: LeaveHistoryRow }) {
  const paid = row.leaveType === 'paid';
  const label = row.period === STANDING_PERIOD
    ? paid ? 'Paid days per year' : 'Unpaid days per month'
    : `${paid ? 'Paid' : 'Unpaid'} days left${row.period ? ` in ${formatLeavePeriod(row.period)}` : ''}`;

  if (row.events.length === 0) {
    return <p className="text-xs text-muted">{label}: not recorded. This was decided before balance changes were logged.</p>;
  }
  return (
    <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs tabular-nums text-muted">
      <span>{label}:</span>
      {row.events.map((event, index) => (
        <span key={`${event.action}:${index}`} className="inline-flex items-center gap-1">
          {index > 0 && <span aria-hidden>·</span>}
          {event.before !== event.after && (
            <>
              <span className="text-foreground">{event.before}</span>
              <ArrowRight className="size-3" aria-hidden />
              <span className="sr-only">to</span>
            </>
          )}
          <span className="text-foreground">{event.after}</span>
          {ACTION_LABEL[event.action]}{event.before === event.after && ', no change'}
        </span>
      ))}
    </p>
  );
}
