'use client';

import { useMemo, useState } from 'react';
import { Check, Clock, Loader2Icon, RotateCcw, TriangleAlert, Users, X } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card';
import { CreatorChipList } from '@/components/creators/CreatorChip';
import { useAuth } from '@/components/AuthProvider';
import {
  useCoverageOffers,
  type ClaimantLoad,
  type CoverageOfferRow,
  type CoverageWithdrawalRow,
} from '@/hooks/useCoverageOffers';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import {
  useAdminLeaveQueue,
  type AdminLeaveRow,
  type LeaveDecisionResult,
} from '@/hooks/useAdminLeaveQueue';
import { useAdminUsers } from '@/hooks/useAdminUsers';
import { LeaveHistory } from './LeaveHistory';
import { getAvatarColor, getInitials } from '@/lib/utils/avatar';
import { addMonths, currentMonthKey, formatDayLabelWithWeekday } from '@/lib/salary/salaryDate';
import { formatRelative, formatShiftWindow, localDayKey, pluralise } from '@/lib/salary/salaryFormat';

/**
 * Coverage — the admin half of the absence pipeline.
 *
 * Two queues, because they are two decisions with different urgency:
 *
 * 1. **Leave requests.** Approving one tombstones the shift occurrence and posts
 *    its creator accounts to the overtime board automatically, where they appear
 *    on every chat agent's calendar. The row says so before you click, including
 *    how many accounts it will release — an approval that quietly uncovers four
 *    creators is not something to discover later.
 * 2. **Cover to assign.** Released accounts with agents' names against them.
 *    Assigning creates the overtime shift and pays it correctly.
 *
 * Plus **History** — decided and withdrawn leave with each request's balance
 * trail, from `leave-ledger` (see `LeaveHistory.tsx`).
 *
 * ## The in-shift / outside-shift distinction is shown, not asked
 *
 * The server works out whether an assignment sits inside the claimant's own
 * shift and prices it accordingly. This screen says which it will be, because it
 * is the difference between "they keep the sales" and "they keep the sales and
 * get paid for the hours" — and an admin approving cover should know which they
 * are authorising.
 *
 * ## Withdrawn absences get a band, because their offers do not survive
 *
 * An agent can cancel approved leave, which deletes every offer that absence
 * created and takes back any overtime already assigned from it. The offers have
 * to be *deleted* rather than kept as history — their ids are derived from the
 * occurrence, so re-approving the same leave has to be able to post them again
 * — which would otherwise leave an admin with four accounts silently gone from
 * the board. `WithdrawnBand` is that account, on the interrupt-band recipe
 * (DESIGN.md §5): attention tint, static dot, no motion.
 */

export default function AdminCoverage() {
  // From the first of last month, not the hook's "yesterday": cover that already
  // happened can still be assigned until payroll closes on it, and payroll never
  // stays open more than one month back. Captured once so the range is stable.
  const [from] = useState(() => `${addMonths(currentMonthKey(), -1)}-01`);
  const { offers, withdrawals, loading, error, refetch } = useCoverageOffers({ claimantDetail: true, from });
  const { rows: pendingLeave, loading: leaveLoading, decide } = useAdminLeaveQueue('pending');

  // Captured once per mount, like the leave queue's clock — the board refetches
  // on every action, and an hour-stale cutoff only means a just-ended window
  // lingers until the tab is reopened.
  const [now] = useState(() => Date.now());

  // Upcoming cover first. An offer whose window has already ended is still a
  // decision (2026-11-17): agents forget to claim and admins forget to assign,
  // and assigning late still pays — the sales follow on the next sync and the
  // hours are whatever was tracked. It sits in its own group below, claimed
  // first, because it is less urgent than tomorrow's gap. Offers from a month
  // payroll has closed on never arrive — the offers route excludes them.
  //
  // Both lists are grouped by shift window: soonest first for upcoming; claimed
  // windows first, then newest, for late.
  const upcoming = offers.filter(o => o.status === 'available' && o.windowEnd > now);
  const late = offers.filter(o => o.status === 'available' && o.windowEnd <= now);
  const upcomingGroups = groupByWindow(upcoming).sort((a, b) => a.start - b.start || a.end - b.end);
  const lateGroups = groupByWindow(late).sort(
    (a, b) => Number(b.claimed) - Number(a.claimed) || b.start - a.start || b.end - a.end,
  );
  // The badge counts decisions someone is waiting on: every upcoming gap, but
  // only the past ones somebody has claimed — an unclaimed past offer would
  // otherwise pin the badge for the rest of the month.
  const toAssignCount = upcoming.length + late.filter(o => o.claimCount > 0).length;
  const assigned = offers.filter(o => o.status === 'assigned');

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Coverage</h2>
        <p className="mt-0.5 max-w-[70ch] text-sm leading-relaxed text-zinc-400">
          Approve time off, then assign the accounts it frees. Approving leave releases the agent&apos;s accounts to
          the overtime board automatically, where they show on every chat agent&apos;s calendar.
        </p>
      </div>

      <WithdrawnBand rows={withdrawals} />

      <Tabs defaultValue="leave">
        <TabsList>
          <TabsTrigger value="leave">
            Leave requests
            {pendingLeave.length > 0 && (
              <span className="ml-1.5 rounded-full bg-orange-500/15 px-1.5 text-[11px] font-semibold tabular-nums text-orange-400">
                {pendingLeave.length}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="assign">
            To assign
            {toAssignCount > 0 && (
              <span className="ml-1.5 rounded-full bg-[#3b82f6]/15 px-1.5 text-[11px] font-semibold tabular-nums text-[#3b82f6]">
                {toAssignCount}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="assigned">Assigned</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
        </TabsList>

        <TabsContent value="leave" className="mt-4">
          <LeaveQueue rows={pendingLeave} loading={leaveLoading} decide={decide} onResolved={refetch} />
        </TabsContent>

        <TabsContent value="assign" className="mt-4">
          {loading && <Skeleton className="h-48 w-full rounded-lg" />}
          {error && !loading && <p className="text-sm text-red-400">{error}</p>}
          {!loading && !error && upcoming.length === 0 && late.length === 0 && (
            <p className="text-sm text-zinc-400">
              Nothing waiting to be covered. Accounts appear here when leave is approved.
            </p>
          )}
          {!loading && !error && upcoming.length > 0 && (
            <OfferGroups groups={upcomingGroups} onChanged={refetch} />
          )}
          {!loading && !error && late.length > 0 && (
            <section className={cn(upcoming.length > 0 && 'mt-6')} aria-labelledby="coverage-late-heading">
              <h3 id="coverage-late-heading" className="text-sm font-semibold">
                Already happened
              </h3>
              <p className="mt-0.5 mb-2.5 max-w-[70ch] text-xs leading-relaxed text-zinc-400">
                Ended with nobody assigned. Assigning now still credits the agent: the sales move to them on the next
                sync, and the hours count if they were clocked in. Withdraw anything nobody actually covered. Offers
                drop off this list once their month&apos;s payroll is finalised.
              </p>
              <OfferGroups groups={lateGroups} onChanged={refetch} />
            </section>
          )}
        </TabsContent>

        <TabsContent value="assigned" className="mt-4">
          {assigned.length === 0 ? (
            <p className="text-sm text-zinc-400">Nothing assigned yet.</p>
          ) : (
            <ul className="divide-y divide-white/[0.07] rounded-lg border border-white/[0.07]">
              {assigned.map(offer => (
                <OfferRow key={offer.offerId} offer={offer} onChanged={refetch} />
              ))}
            </ul>
          )}
        </TabsContent>

        {/* Mounted only while selected (Radix), so opening it after deciding a
            request in the queue is what refreshes it. */}
        <TabsContent value="history" className="mt-4">
          <LeaveHistory />
        </TabsContent>
      </Tabs>
    </div>
  );
}

// ─── Withdrawn absences ─────────────────────────────

/**
 * Leave cancelled after it was approved — what came off the board and whose
 * overtime went with it.
 *
 * Renders nothing when there is nothing to report. That is the one case where a
 * band may vanish rather than state its empty case: it is not a threshold
 * control an admin adjusts, it is an account of events, and an empty one would
 * be a permanent "no absences have been cancelled" strip above every queue.
 */
function WithdrawnBand({ rows }: { rows: CoverageWithdrawalRow[] }) {
  if (rows.length === 0) return null;

  return (
    <div className="rounded-lg border border-orange-500/20 bg-orange-500/[0.06] px-3 py-2.5">
      <p className="flex items-center gap-1.5 text-xs font-medium text-orange-400">
        {/* Static by design — a pulse on a console people sit in front of all day
            trains them to stop seeing it (DESIGN.md §5). */}
        <span className="size-1.5 rounded-full bg-orange-400" aria-hidden />
        Cancelled after approval
      </p>

      <ul className="mt-1.5 space-y-1">
        {rows.map(row => (
          <li key={row.leaveId} className="text-sm leading-relaxed text-zinc-300">
            <span className="font-medium">{row.displayName}</span>
            <span className="text-zinc-400">
              {' withdrew their '}
              {row.leaveType} leave on {formatDayLabelWithWeekday(row.day)}
              {row.shiftRestored ? ' · shift restored' : ' · shift could not be restored — check the roster'}
            </span>
            {/* The revert is the part an admin has to verify, so it is named in
                full rather than counted: "2 reverted" does not tell you whether
                to go and speak to anyone. */}
            {row.reverted.length > 0 ? (
              <span className="text-zinc-400">
                {' · overtime cancelled for '}
                {row.reverted
                  .map(entry => `${entry.displayName} (${entry.creatorNames.join(', ')})`)
                  .join(', ')}
              </span>
            ) : (
              <span className="text-zinc-400">
                {' · '}
                {pluralise(row.creatorNames.length, 'account')} taken off the board, none assigned
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

// ─── Leave queue ─────────────────────────────────────────────────────

function LeaveQueue({
  rows,
  loading,
  decide,
  onResolved,
}: {
  rows: AdminLeaveRow[];
  loading: boolean;
  decide: (leaveId: string, action: 'approve' | 'deny') => Promise<LeaveDecisionResult | null>;
  onResolved: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);

  // Captured once per mount rather than read during render: an impure clock read
  // in a render body makes the output depend on when React happened to
  // re-render, and "in N days" does not need to be live to the millisecond.
  const [now] = useState(() => Date.now());

  async function resolve(row: AdminLeaveRow, action: 'approve' | 'deny') {
    setBusy(row.leaveId);
    try {
      const coverage = await decide(row.leaveId, action);

      if (action === 'deny') {
        toast.success('Leave denied \u2014 the agent has been notified');
      } else if (coverage?.noAssignments) {
        // Not an error, but the admin has to know: the shift went away and no
        // accounts were posted for cover, because none were ever assigned to it.
        toast.warning('Leave approved, but that shift had no accounts assigned \u2014 nothing was posted for cover.');
      } else if (coverage) {
        toast.success(
          `Leave approved \u2014 ${pluralise(coverage.offersCreated, 'account')} posted for cover (${coverage.creatorNames.join(', ')})`,
        );
      } else {
        toast.success('Leave approved');
      }

      onResolved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not reach the server.');
    } finally {
      setBusy(null);
    }
  }

  if (loading) return <Skeleton className="h-40 w-full rounded-lg" />;

  if (rows.length === 0) {
    return <p className="text-sm text-zinc-400">Nothing outstanding.</p>;
  }

  return (
    <ul className="divide-y divide-white/[0.07] rounded-lg border border-white/[0.07]">
      {rows.map(row => {
        const daysAway = Math.round((row.occurrenceStart - now) / 86_400_000);

        return (
          <li key={row.leaveId} className="flex flex-wrap items-start justify-between gap-3 px-3 py-3">
            <div className="flex min-w-0 flex-1 gap-2.5">
              <Avatar className="size-7 shrink-0">
                <AvatarImage src={row.photoURL ?? undefined} alt="" />
                <AvatarFallback style={{ backgroundColor: getAvatarColor(row.displayName ?? row.userId) }}>
                  {getInitials(row.displayName ?? row.userId)}
                </AvatarFallback>
              </Avatar>

              <div className="min-w-0">
                <p className="text-sm">
                  <span className="font-medium">{row.displayName ?? 'Unknown user'}</span>
                  <span className="text-zinc-400"> · {row.leaveType} leave</span>
                </p>
                <p className="mt-0.5 text-xs text-zinc-400">
                  {formatDayLabelWithWeekday(new Date(row.occurrenceStart).toISOString().slice(0, 10))}
                  {daysAway >= 0 && ` · in ${pluralise(daysAway, 'day')}`}
                  {' · asked '}
                  {formatRelative(row.requestedAt)}
                </p>
                {/* The reason is the whole basis of the decision, so it renders in
                    full rather than truncated behind a hover (DESIGN.md §5). */}
                {row.reason && <p className="mt-1.5 max-w-[70ch] text-sm leading-relaxed text-zinc-400">{row.reason}</p>}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <Button
                size="sm"
                variant="outline"
                disabled={busy === row.leaveId}
                onClick={() => void resolve(row, 'approve')}
                className="border-green-500/30 bg-green-500/10 text-green-400 hover:bg-green-500/15"
              >
                {busy === row.leaveId && <Loader2Icon className="activity-spinner size-3.5" aria-hidden />}
                <Check className="size-3.5" aria-hidden />
                Approve
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={busy === row.leaveId}
                onClick={() => void resolve(row, 'deny')}
                className="text-red-400 hover:text-red-300"
              >
                Deny
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

// ─── Offers grouped by shift window ──────────────────────────────────

interface OfferGroup {
  key: string;
  start: number;
  end: number;
  /** The company (salary) day the window belongs to. */
  day: string;
  /** Whether anyone has claimed at least one account in the window. */
  claimed: boolean;
  offers: CoverageOfferRow[];
}

/** One group per exact start and end. Inside it: claimed accounts first, then by name. */
function groupByWindow(offers: CoverageOfferRow[]): OfferGroup[] {
  const groups = new Map<string, OfferGroup>();
  for (const offer of offers) {
    const key = `${offer.windowStart}-${offer.windowEnd}`;
    let group = groups.get(key);
    if (!group) {
      group = { key, start: offer.windowStart, end: offer.windowEnd, day: offer.day, claimed: false, offers: [] };
      groups.set(key, group);
    }
    group.offers.push(offer);
    if (offer.claimCount > 0) group.claimed = true;
  }
  for (const group of groups.values()) {
    group.offers.sort(
      (a, b) =>
        Number(b.claimCount > 0) - Number(a.claimCount > 0) || a.creatorName.localeCompare(b.creatorName),
    );
  }
  return [...groups.values()];
}

/**
 * The date and time are both on the viewer's clock, so the pair names one real
 * moment. Where that date is not the company day the cover is filed under, the
 * heading says so, because the claimant cards count by company day.
 */
function OfferGroups({ groups, onChanged }: { groups: OfferGroup[]; onChanged: () => void }) {
  const { timezone } = useViewerTimezone();

  return (
    <div className="space-y-4">
      {groups.map(group => {
        const localDay = localDayKey(group.start, timezone);
        const headingId = `coverage-window-${group.key}`;
        return (
          <section
            key={group.key}
            aria-labelledby={headingId}
            className="overflow-hidden rounded-lg border border-white/[0.07]"
          >
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-white/[0.07] bg-white/[0.025] px-3 py-2">
              <h4 id={headingId} className="flex flex-wrap items-center gap-x-1.5 text-sm font-medium tabular-nums">
                <Clock className="size-3.5 text-zinc-400" aria-hidden />
                {formatDayLabelWithWeekday(localDay)}
                <span className="font-normal text-zinc-400">
                  · {formatShiftWindow(group.start, (group.end - group.start) / 3_600_000, timezone)}
                  {localDay !== group.day && ` · counts as ${formatDayLabelWithWeekday(group.day)}`}
                </span>
              </h4>
              <span className="text-xs tabular-nums text-zinc-400">{pluralise(group.offers.length, 'account')}</span>
            </div>
            <ul className="divide-y divide-white/[0.07]">
              {group.offers.map(offer => (
                <OfferRow key={offer.offerId} offer={offer} onChanged={onChanged} hideDay />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

// ─── Offer row ───────────────────────────────────────────────────────

function OfferRow({
  offer,
  onChanged,
  hideDay = false,
}: {
  offer: CoverageOfferRow;
  onChanged: () => void;
  /** The group heading above already gives the date. */
  hideDay?: boolean;
}) {
  const { user } = useAuth();
  const { users } = useAdminUsers();
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<string>('');

  // Claimants first, then everyone else. The board is first-come, so the people
  // who put their names down should not have to be hunted for in an alphabetical
  // list of the whole team.
  const candidates = useMemo(() => {
    const claimants = new Set(offer.claims?.map(c => c.userId) ?? []);
    return users
      .filter(u => !u.isArchived && u.groups?.includes('CA') && u.uid !== offer.originalUserId)
      .map(u => ({ uid: u.uid, displayName: u.displayName ?? u.uid, claimed: claimants.has(u.uid) }))
      .sort((a, b) => Number(b.claimed) - Number(a.claimed) || a.displayName.localeCompare(b.displayName));
  }, [users, offer]);

  async function assign(userId: string) {
    if (!user) return;
    setBusy(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/ca-coverage/assign', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ offerId: offer.offerId, userId }),
      });

      if (!res.ok) {
        let message = `Could not assign (${res.status})`;
        try {
          const body = await res.json();
          if (body?.error) message = body.error;
        } catch {
          /* keep the status-based message */
        }
        toast.error(message);
        return;
      }

      const body = (await res.json()) as { inShift: boolean; merged: boolean; lateCover?: boolean };
      toast.success(
        body.lateCover
          ? body.inShift
            ? 'Assigned after the fact — the sales move to them on the next sync'
            : 'Overtime credited after the fact — sales on the next sync, hours from what they tracked'
          : body.inShift
          ? 'Assigned inside their existing shift — sales only, hours unchanged'
          : body.merged
            ? 'Added to their overtime shift — the hourly rate now reflects the extra account'
            : 'Overtime shift created — paid hours plus the sales',
      );
      setPicked('');
      onChanged();
    } catch {
      toast.error('Could not reach the server. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function release(cancel: boolean) {
    if (!user) return;
    setBusy(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch(
        `/api/ca-coverage/assign?offerId=${encodeURIComponent(offer.offerId)}${cancel ? '&cancel=true' : ''}`,
        { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } },
      );
      if (!res.ok) {
        // The server says why when it refuses — e.g. payroll has closed on the
        // month, now that last month's assignments are on this screen.
        let message = 'Could not update this offer';
        try {
          const body = await res.json();
          if (body?.error) message = body.error;
        } catch {
          /* keep the generic message */
        }
        toast.error(message);
        return;
      }
      toast.success(cancel ? 'Withdrawn from the board' : 'Put back on the board');
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  const isAssigned = offer.status === 'assigned';

  const photoById = useMemo(() => new Map(users.map(u => [u.uid, u.photoURL ?? null])), [users]);

  return (
    <li className="flex flex-wrap items-start justify-between gap-3 px-3 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{offer.creatorName}</p>
        {hideDay ? (
          offer.originalUserName && (
            <p className="mt-0.5 text-xs text-zinc-400">Released by {offer.originalUserName}</p>
          )
        ) : (
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-zinc-400">
            <Clock className="size-3" aria-hidden />
            {formatDayLabelWithWeekday(offer.day)}
            {offer.originalUserName && <>· released by {offer.originalUserName}</>}
          </p>
        )}

        {isAssigned ? (
          <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-sm">
            <span className="text-zinc-400">Covered by</span>
            <span className="font-medium">{offer.assignedToName ?? 'Unknown'}</span>
            <span
              className={cn(
                'rounded-full px-1.5 py-px text-[10px] font-medium',
                offer.assignedInShift ? 'bg-zinc-500/15 text-zinc-400' : 'bg-green-500/10 text-green-400',
              )}
            >
              {offer.assignedInShift ? 'Sales only' : 'Paid hours + sales'}
            </span>
          </p>
        ) : offer.claimCount > 0 ? (
          <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-zinc-400">
            <Users className="size-3" aria-hidden />
            {offer.claims?.map(claim => (
              <ClaimantChip
                key={claim.userId}
                claim={claim}
                day={offer.day}
                photoURL={photoById.get(claim.userId) ?? null}
              />
            )) ?? `${offer.claimCount} claimed`}
          </p>
        ) : (
          <p className="mt-1.5 flex items-center gap-1.5 text-xs text-orange-400">
            <TriangleAlert className="size-3" aria-hidden />
            Nobody has claimed this yet
          </p>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {isAssigned ? (
          <>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => void release(false)} className="text-zinc-400">
                  <RotateCcw className="size-3.5" aria-hidden />
                  Unassign
                </Button>
              </TooltipTrigger>
              <TooltipContent className="max-w-56 text-center leading-relaxed">
                Deletes the shift this created and puts the account back on the board.
              </TooltipContent>
            </Tooltip>
          </>
        ) : (
          <>
            <Select
              value={picked}
              onValueChange={value => {
                setPicked(value);
                void assign(value);
              }}
              disabled={busy}
            >
              <SelectTrigger size="sm" className="w-48">
                <SelectValue placeholder="Assign to…" />
              </SelectTrigger>
              <SelectContent>
                {candidates.map(candidate => (
                  <SelectItem key={candidate.uid} value={candidate.uid}>
                    {candidate.displayName}
                    {candidate.claimed && <span className="ml-1.5 text-xs text-green-400">claimed</span>}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => void release(true)}
                  className="text-zinc-400 hover:text-red-400"
                  aria-label="Withdraw from the board"
                >
                  <X aria-hidden />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Withdraw — nobody needs to cover this</TooltipContent>
            </Tooltip>
          </>
        )}
      </div>
    </li>
  );
}

// ─── Claimant chip ───────────────────────────────────────────────────

type Claim = NonNullable<CoverageOfferRow['claims']>[number];

const SHIFT_KIND_LABEL: Record<ClaimantLoad['shifts'][number]['kind'], string | null> = {
  regular: null,
  overtime: 'Overtime shift',
  cover: 'Cover record \u2014 sales only',
};

/**
 * One claimant, with what they already carry that day.
 *
 * The account count is on the chip itself, not only in the card: it is the
 * figure an admin compares claimants by, and a fact that lives only behind a
 * hover is one a keyboard user never reaches (DESIGN.md §5). The card holds the
 * detail behind it — their shifts that day, which accounts are on each, any
 * other cover they have claimed, and how many accounts this assignment would
 * leave them on. The trigger is a real button so focus opens it too.
 *
 * There is no account cap to flag (removed 2026-10-20) — the load is shown so
 * the admin can weigh claimants, not to enforce a limit.
 */
function ClaimantChip({ claim, day, photoURL }: { claim: Claim; day: string; photoURL: string | null }) {
  const { timezone } = useViewerTimezone();
  const load = claim.load;

  if (!load) {
    return <span className="rounded bg-white/[0.08] px-1.5 py-px text-zinc-300">{claim.displayName}</span>;
  }

  return (
    <HoverCard openDelay={150} closeDelay={100}>
      <HoverCardTrigger asChild>
        <button
          type="button"
          className={cn(
            'inline-flex items-center gap-1 rounded bg-white/[0.08] px-1.5 py-px text-zinc-300 outline-none',
            'hover:bg-white/[0.12] focus-visible:ring-[3px] focus-visible:ring-ring/50',
          )}
        >
          {claim.displayName}
          <span className="tabular-nums text-zinc-400">
            <span aria-hidden>· </span>
            {pluralise(load.accountCount, 'acct')}
          </span>
        </button>
      </HoverCardTrigger>

      <HoverCardContent align="start" className="w-80 space-y-3 p-3">
        <div className="flex items-center gap-2.5">
          <Avatar className="size-8 shrink-0">
            <AvatarImage src={photoURL ?? undefined} alt="" />
            <AvatarFallback style={{ backgroundColor: getAvatarColor(claim.displayName) }}>
              {getInitials(claim.displayName)}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{claim.displayName}</p>
            <p className="text-[11px] text-zinc-400">
              <span className="tabular-nums">{pluralise(load.accountCount, 'account')}</span> on{' '}
              {formatDayLabelWithWeekday(day)} · claimed {formatRelative(claim.claimedAt)}
            </p>
          </div>
        </div>

        <div className="rounded-md border border-white/[0.07] bg-white/[0.025] px-2.5 py-2 text-xs">
          <p className="text-zinc-300">
            {load.inShift ? 'Inside their own shift \u2014 sales only' : 'Outside their hours \u2014 paid overtime'}
          </p>
          <p className="mt-0.5 tabular-nums text-zinc-400">
            Would be on {pluralise(load.projected, 'account')}
            {load.alsoClaimedCreatorIds.length > 0 && ', counting their other claims'}
          </p>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-medium text-zinc-400">Shifts that day</p>
          {load.shifts.length === 0 ? (
            <p className="text-xs text-zinc-400">No shift that day.</p>
          ) : (
            <ul className="space-y-2">
              {load.shifts.map(shift => {
                const kindLabel = SHIFT_KIND_LABEL[shift.kind];
                const overtimeCount = shift.overtimeCreatorIds.length;
                return (
                  <li key={`${shift.start}-${shift.end}`} className="space-y-1">
                    <p className="text-xs tabular-nums text-zinc-300">
                      {formatShiftWindow(shift.start, (shift.end - shift.start) / 3_600_000, timezone)}
                      {kindLabel && <span className="text-zinc-400"> · {kindLabel}</span>}
                      {/* The ring's meaning, in words beside it (DESIGN.md §5).
                          On a fully-overtime shift the kind label already says it. */}
                      {shift.kind === 'regular' && overtimeCount > 0 && (
                        <span className="text-orange-400"> · +{overtimeCount} OT</span>
                      )}
                    </p>
                    <CreatorChipList
                      creatorIds={shift.creatorIds}
                      overtimeIds={shift.overtimeCreatorIds}
                      size="xs"
                      emptyLabel="No accounts assigned"
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {load.alsoClaimedCreatorIds.length > 0 && (
          <div className="space-y-1">
            <p className="text-xs font-medium text-zinc-400">Also claimed that day</p>
            <CreatorChipList creatorIds={load.alsoClaimedCreatorIds} size="xs" />
          </div>
        )}

        {claim.note && (
          <p className="max-w-[70ch] text-xs leading-relaxed text-zinc-400">
            <span className="text-zinc-300">Note:</span> {claim.note}
          </p>
        )}
      </HoverCardContent>
    </HoverCard>
  );
}
