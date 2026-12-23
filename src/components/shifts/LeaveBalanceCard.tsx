'use client';

import { useCallback, useState } from 'react';
import { X } from 'lucide-react';
import { Button, Card, Chip, Skeleton } from '@heroui/react';
import { LoadError } from '@/components/states/LoadError';
import { useBootPhase } from '@/contexts/BootLoaderContext';
import { useUserData } from '@/hooks/useUserData';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import { toLocalDateStr } from '@/lib/utils/timezone';
import { useLeaveRequests, type LeaveRequest } from '@/hooks/useLeaveRequests';
import { computeLeaveBalance, describeLeaveBalance, leavePeriodOf } from '@/lib/leave/leaveBalance';
import { useNow } from '@/hooks/useNow';
import { currentMonthKey, formatDayLabelWithWeekday, formatMonthName } from '@/lib/salary/salaryDate';
import { pluralise } from '@/lib/salary/salaryFormat';

/**
 * How much time off the agent has left, and what happened to what they asked for.
 *
 * Deliberately small, and deliberately **not a link** — there is nowhere to send
 * anyone. Requesting leave happens on the calendar directly below.
 *
 * It briefly linked to `/ca-portal/shifts`, which bounced anyone without that
 * page's separate permission back to the home page. That page has since been
 * deleted, but the rule it taught stands: **a dashboard card must not link to a
 * page the viewer may not hold.**
 *
 * ## This card is the only place a decision lands
 *
 * There is **no notification when leave is approved or denied** (ca-salary.md
 * §11) — the approver hears about the request, the agent never hears the answer.
 * The only other rendering of an outcome is the badge on that shift's calendar
 * cell, which may be three weeks out and invisible in the default week view. So
 * an agent could be denied a day and find out by not being on the roster.
 *
 * `Decisions` is that missing channel: every request decided in the last
 * {@link DECISION_WINDOW_DAYS} days shows here, coloured by outcome and naming
 * the date, until the agent dismisses it. Dismissal is per-browser
 * (`localStorage`) rather than a Firestore write — this is an acknowledgement,
 * not a fact anyone else needs, and a write per dismissal would be a document
 * update to say "I saw that".
 *
 * ## Balances are per month (unpaid) and per year (paid)
 *
 * Derived by `computeLeaveBalance` from the allowance on the user document and
 * the agent's own requests — the same function the request route checks
 * against, so the card and the refusal cannot disagree. Unpaid shows **this
 * month only**: unpaid leave always comes out of the current month's pool, even
 * when the shift is next month, so next month's pool has nothing to show until
 * it becomes the current one. Paid shows the year, and only for someone with `hasPaidLeave`.
 *
 * The numbers wait for the request list: a balance computed from an empty list
 * that has not loaded yet would show the full allowance as fact.
 */

/** How long a decided request keeps announcing itself on the dashboard. */
const DECISION_WINDOW_DAYS = 14;

const DISMISSED_KEY = 'bluu_leave_decisions_seen_v1';

/**
 * Which decisions this browser has already acknowledged.
 *
 * Every access is wrapped: `localStorage` throws outright in a private window
 * and with site data blocked, and a dismissal list is never worth taking the
 * card down for. Failing to an empty list means the agent sees a pill again —
 * the safe direction, since the alternative is silently hiding the only place a
 * denial is ever shown.
 */
function readDismissed(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(DISMISSED_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

export function LeaveBalanceCard() {
  const { userData, loading } = useUserData();
  const { leaveRequests, loading: leaveLoading, error: leaveError, refetch } = useLeaveRequests();
  const now = useNow();

  // Gated like every other async block on this dashboard, so the boot loader
  // lifts on a complete page rather than on one finished card over two skeletons.
  useBootPhase('ca-leave-balance', loading && !userData);

  // A balance of zero and a balance not yet known are not the same fact. Without
  // this the card asserted "0 unpaid days left" as truth for the whole fetch —
  // wrong status rather than missing status, about someone's time off.
  if (loading && !userData) {
    return (
      <Card className="flex-row items-center gap-6" aria-busy="true" aria-label="Loading your time off">
        <Skeleton className="h-6 w-20 rounded-lg" />
        <Skeleton className="h-6 w-40 rounded-lg" />
      </Card>
    );
  }

  const hasPaidLeave = userData?.hasPaidLeave === true;
  const known = !leaveLoading && !leaveError;
  // Unpaid leave always comes out of the current month's pool, even for a shift
  // next month, so there is no separate "next month" figure to show.
  const thisMonth = currentMonthKey(now);
  const unpaidNow = computeLeaveBalance(userData, leaveRequests, 'unpaid', thisMonth);
  const year = leavePeriodOf('paid', { occurrenceStart: now });
  const paid = computeLeaveBalance(userData, leaveRequests, 'paid', year);
  const pending = leaveRequests.filter(r => r.status === 'pending').length;

  return (
    <Card role="region" aria-labelledby="time-off" className="gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
          <h2 id="time-off" className="text-base font-medium">Time off</h2>
          {/* No balance without the requests it is worked out from: the full allowance would read as fact. */}
          {!leaveError && <dl className="flex flex-wrap items-baseline gap-x-6 gap-y-1.5">
            <BalanceFigure
              value={known ? unpaidNow.remaining : null}
              label={`unpaid left in ${formatMonthName(thisMonth)}`}
              title={describeLeaveBalance(unpaidNow, { omitZeroUsed: true })}
            />
            {hasPaidLeave && (
              <BalanceFigure value={known ? paid.remaining : null} label={`paid left in ${year}`} title={describeLeaveBalance(paid, { omitZeroUsed: true })} />
            )}
          </dl>}
        </div>
        {!leaveError && pending > 0 && <Chip size="sm" variant="soft" color="warning">{pluralise(pending, 'request')} awaiting approval</Chip>}
      </div>

      {/* An unreadable list is not an empty one, and this card is the only place a decision appears. */}
      {leaveError ? <LoadError message="Your time-off requests could not be read." onRetry={refetch} />
        : !leaveLoading && <Decisions leaveRequests={leaveRequests} />}
    </Card>
  );
}

/**
 * Recently decided requests, until acknowledged.
 *
 * A row each, not chips beside the balance: an approval and a denial are the two
 * things on this card an agent has to *act* on.
 */
function Decisions({ leaveRequests }: { leaveRequests: LeaveRequest[] }) {
  // Read once, lazily, rather than in an effect that then calls `setState` —
  // that shape renders the pills and immediately re-renders without the ones
  // already dismissed, which is a visible flash of something the agent has
  // already dealt with. The `window` guard is what keeps the initializer safe if
  // this ever renders on the server; today it cannot, because the parent is
  // still in its skeleton branch until `useUserData` resolves on the client.
  const [dismissed, setDismissed] = useState<string[]>(readDismissed);

  // Not read during render — that would make the output depend on when React
  // happened to re-render, and the rule that forbids it is the same one
  // `ShiftCalendar` follows. It matters here for the same reason: this renderer
  // routinely stays open for weeks (rule 9c), so a clock captured once at mount
  // would keep a fortnight-old decision pinned to the dashboard forever.
  // Refreshed when the window comes back to the user, which is when they would
  // next look at it.
  const now = useNow();
  const { timezone } = useViewerTimezone();

  const dismiss = useCallback((leaveId: string) => {
    setDismissed(prev => {
      const next = [...prev, leaveId];
      try {
        window.localStorage.setItem(DISMISSED_KEY, JSON.stringify(next.slice(-50)));
      } catch {
        /* see above */
      }
      return next;
    });
  }, []);

  const cutoff = now - DECISION_WINDOW_DAYS * 86_400_000;
  const recent = leaveRequests.filter(r => {
    if (r.status === 'pending' || dismissed.includes(r.leaveId)) return false;
    const resolved = r.resolvedAt ? Date.parse(r.resolvedAt) : NaN;
    return Number.isFinite(resolved) && resolved >= cutoff;
  });

  if (recent.length === 0) return null;

  return (
    <ul className="flex flex-col divide-y divide-separator border-t border-separator pt-1">
      {recent.map(leave => {
        const outcome = leave.status === 'approved' ? 'approved' : 'denied';
        const day = formatDayLabelWithWeekday(toLocalDateStr(leave.occurrenceStart, timezone));
        return (
          <li key={leave.leaveId} className="flex items-center gap-3 py-1.5 text-sm">
            <span className="min-w-0 flex-1">Time off on {day}</span>
            {/* The word carries the outcome, not the hue. */}
            <Chip size="sm" variant="soft" color={outcome === 'approved' ? 'success' : 'danger'}>{outcome === 'approved' ? 'Approved' : 'Denied'}</Chip>
            <Button isIconOnly size="sm" variant="ghost" className="text-muted" aria-label={`Dismiss ${outcome} time off for ${day}`} onPress={() => dismiss(leave.leaveId)}>
              <X className="size-4" aria-hidden />
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

function BalanceFigure({ value, label, title }: { value: number | null; label: string; title: string }) {
  return (
    // Reversed in CSS, not in the DOM: the number reads first, but a `dt` is paired with the `dd` after it.
    <div className="flex flex-row-reverse items-baseline gap-1.5" title={value === null ? undefined : title}>
      <dt className="text-sm text-muted">
        {label}
        {value !== null && <span className="sr-only"> ({title})</span>}
      </dt>
      <dd className="text-xl font-semibold tabular-nums">
        {value === null ? <Skeleton className="inline-block size-4 rounded align-middle" /> : Math.max(0, value)}
      </dd>
    </div>
  );
}
