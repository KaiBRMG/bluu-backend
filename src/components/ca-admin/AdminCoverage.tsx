'use client';

import { useMemo, useState } from 'react';
import { CalendarCheck, Clock, RotateCcw, ShieldCheck, TriangleAlert, X } from 'lucide-react';
import { Alert, Button, Card, Chip, Popover, Skeleton, toast, Tooltip } from '@heroui/react';
import { CreatorChip, CreatorChipList } from '@/components/creators/CreatorChip';
import { countedOptions, Segmented } from '@/components/filters/Segmented';
import { PersonPicker, type PickerPerson } from '@/components/people/PersonPicker';
import { UserAvatar } from '@/components/people/UserAvatar';
import { LoadError } from '@/components/states/LoadError';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import {
  useCoverageOffers,
  type ClaimantLoad,
  type CoverageOfferRow,
  type CoverageWithdrawalRow,
} from '@/hooks/useCoverageOffers';
import { useAdminLeaveQueue, type AdminLeaveRow, type LeaveDecisionResult } from '@/hooks/useAdminLeaveQueue';
import { useAdminUsers, type AdminFullUser } from '@/hooks/useAdminUsers';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import { addMonths, currentMonthKey, formatDayLabelWithWeekday, toDayKey } from '@/lib/salary/salaryDate';
import { formatRelative, formatShiftWindow, localDayKey, pluralise } from '@/lib/salary/salaryFormat';
import { LeaveHistory } from './LeaveHistory';

/**
 * Coverage — the admin half of the absence pipeline (a Queue, REDESIGN.md §4.8).
 *
 * Two queues, because they are two decisions with different urgency:
 *
 * 1. **Leave requests.** Approving one tombstones the shift occurrence and posts
 *    its creator accounts to the overtime board, where they appear on every chat
 *    agent's calendar.
 * 2. **To assign.** Released accounts with agents' names against them. Assigning
 *    creates the overtime shift and pays it correctly.
 *
 * Plus **Assigned**, and **History**: decided and withdrawn leave with each
 * request's balance trail (`LeaveHistory.tsx`).
 *
 * The server works out whether an assignment sits inside the claimant's own
 * shift and prices it accordingly. This screen says which it will be, because it
 * is the difference between "they keep the sales" and "they keep the sales and
 * get paid for the hours".
 */

type View = 'leave' | 'assign' | 'assigned' | 'history';
const VIEWS: { value: View; label: string }[] = [
  { value: 'leave', label: 'Leave requests' },
  { value: 'assign', label: 'To assign' },
  { value: 'assigned', label: 'Assigned' },
  { value: 'history', label: 'History' },
];

const failure = (err: unknown, fallback: string) =>
  toast.danger(err instanceof Error && !(err instanceof TypeError) ? err.message : fallback);
const UNREACHABLE = 'Could not reach the server. Check your connection and try again.';

export default function AdminCoverage() {
  // From the first of last month, not the hook's "yesterday": cover that already
  // happened can still be assigned until payroll closes on it, and payroll never
  // stays open more than one month back. Captured once so the range is stable.
  const [from] = useState(() => `${addMonths(currentMonthKey(), -1)}-01`);
  const board = useCoverageOffers({ claimantDetail: true, from });
  const { offers, withdrawals, refetch } = board;
  const leave = useAdminLeaveQueue('pending');
  const { users } = useAdminUsers();
  const [view, setView] = useState<View>('leave');

  // Captured once per mount: an hour-stale cutoff only means a just-ended window
  // lingers until the tab is reopened.
  const [now] = useState(() => Date.now());

  // An offer whose window has ended is still a decision (2026-11-17): agents
  // forget to claim and admins forget to assign, and assigning late still pays.
  // It sits in its own group below, because it is less urgent than tomorrow's
  // gap. Offers from a month payroll has closed on never arrive.
  const open = offers.filter(o => o.status === 'available');
  const upcoming = open.filter(o => o.windowEnd > now);
  const late = open.filter(o => o.windowEnd <= now);
  const upcomingGroups = groupByWindow(upcoming).sort((a, b) => a.start - b.start || a.end - b.end);
  const lateGroups = groupByWindow(late).sort(
    (a, b) => Number(b.claimed) - Number(a.claimed) || b.start - a.start || b.end - a.end,
  );
  const assigned = offers.filter(o => o.status === 'assigned');

  // Counts decisions someone is waiting on: every upcoming gap, but only the past
  // ones somebody has claimed. An unclaimed past offer would otherwise pin the
  // count for the rest of the month.
  const toAssign = upcoming.length + late.filter(o => o.claimCount > 0).length;
  const options = VIEWS.map(option => {
    const count = option.value === 'leave' ? leave.rows.length : option.value === 'assign' ? toAssign : 0;
    return count > 0 ? countedOptions([option], { [option.value]: count } as Record<View, number>)[0] : option;
  });

  // Only the first read blanks the list; a refresh after a decision keeps it.
  const boardState = board.error
    ? <LoadError message={board.error} onRetry={refetch} />
    : board.loading && offers.length === 0 ? <QueueSkeleton /> : null;

  return (
    <div className="flex flex-col gap-5">
      <WithdrawnAlert rows={withdrawals} />
      <Segmented aria-label="Coverage view" value={view} options={options} onChange={setView} />

      {view === 'leave' && (
        <LeaveQueue
          rows={leave.rows} loading={leave.loading} error={leave.error} now={now}
          onRetry={leave.refetch} decide={leave.decide} onResolved={refetch}
        />
      )}

      {view === 'assign' && (boardState ?? (open.length === 0 ? (
        <PageEmptyState icon={ShieldCheck} title="Nothing waiting to be covered" description="Accounts appear here when leave is approved." />
      ) : (
        <div className="flex flex-col gap-8">
          {upcomingGroups.length > 0 && <OfferGroups groups={upcomingGroups} users={users} onChanged={refetch} />}
          {lateGroups.length > 0 && (
            <section aria-labelledby="coverage-late" className="flex flex-col gap-3">
              <div>
                <h2 id="coverage-late" className="text-base font-semibold">Already happened</h2>
                <p className="mt-1 max-w-prose text-sm text-muted">
                  Ended with nobody assigned. Assigning now still credits the agent: the sales move to them on the
                  next sync, and the hours count if they were clocked in. Withdraw anything nobody covered. These
                  leave the list once their month&apos;s payroll is finalised.
                </p>
              </div>
              <OfferGroups groups={lateGroups} users={users} onChanged={refetch} />
            </section>
          )}
        </div>
      )))}

      {view === 'assigned' && (boardState ?? (assigned.length === 0 ? (
        <PageEmptyState icon={ShieldCheck} title="Nothing assigned yet" description="Cover you assign shows here, with who holds it." />
      ) : (
        <ul className="flex flex-col gap-2">
          {assigned.map(offer => (
            <li key={offer.offerId} className="rounded-2xl bg-surface p-4"><OfferRow offer={offer} users={users} onChanged={refetch} /></li>
          ))}
        </ul>
      )))}

      {/* Mounted only while chosen, so opening it after a decision re-reads it. */}
      {view === 'history' && <LeaveHistory />}
    </div>
  );
}

function QueueSkeleton() {
  return (
    <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading">
      {[0, 1, 2].map(i => <Skeleton key={i} className="h-28 rounded-2xl" />)}
    </div>
  );
}

// ─── Withdrawn absences ─────────────────────────────

/**
 * Leave cancelled after it was approved: what came off the board and whose
 * overtime went with it. The cancelled offers are deleted (their ids derive from
 * the occurrence, so re-approving has to be able to post them again), which
 * makes this the only account of them.
 */
function WithdrawnAlert({ rows }: { rows: CoverageWithdrawalRow[] }) {
  if (rows.length === 0) return null;
  return (
    <Alert status="warning">
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Title>Cancelled after approval</Alert.Title>
        <Alert.Description>
          <ul className="flex flex-col gap-1">
            {rows.map(row => (
              <li key={row.leaveId}>
                <span className="font-medium text-foreground">{row.displayName}</span>
                {` withdrew their ${row.leaveType} leave on ${formatDayLabelWithWeekday(row.day)}. `}
                {row.shiftRestored ? 'Their shift is back. ' : 'Their shift could not be restored, so check the roster. '}
                {/* Named in full, not counted: this is what tells an admin whom to speak to. */}
                {row.reverted.length > 0
                  ? `Overtime cancelled for ${row.reverted.map(entry => `${entry.displayName} (${entry.creatorNames.join(', ')})`).join(', ')}.`
                  : `${pluralise(row.creatorNames.length, 'account')} taken off the board, none assigned.`}
              </li>
            ))}
          </ul>
        </Alert.Description>
      </Alert.Content>
    </Alert>
  );
}

// ─── Leave queue ─────────────────────────────────────────────────────

function LeaveQueue({ rows, loading, error, now, onRetry, decide, onResolved }: {
  rows: AdminLeaveRow[];
  loading: boolean;
  error: string | null;
  now: number;
  onRetry: () => void;
  decide: (leaveId: string, action: 'approve' | 'deny') => Promise<LeaveDecisionResult | null>;
  onResolved: () => void;
}) {
  const [busy, setBusy] = useState<{ id: string; action: 'approve' | 'deny' } | null>(null);

  async function resolve(row: AdminLeaveRow, action: 'approve' | 'deny') {
    setBusy({ id: row.leaveId, action });
    try {
      const coverage = await decide(row.leaveId, action);
      if (action === 'deny') {
        toast.success('Leave denied', { description: 'The agent sees the answer on their dashboard.' });
      } else if (coverage?.noAssignments) {
        // Not an error, but the admin has to know: the shift went away and no
        // accounts were posted for cover, because none were ever assigned to it.
        toast.warning('Leave approved, nothing to cover', { description: 'That shift had no accounts assigned.' });
      } else if (coverage) {
        toast.success('Leave approved', {
          description: `${pluralise(coverage.offersCreated, 'account')} posted for cover: ${coverage.creatorNames.join(', ')}`,
        });
      } else {
        toast.success('Leave approved');
      }
      onResolved();
    } catch (err) {
      failure(err, UNREACHABLE);
    } finally {
      setBusy(null);
    }
  }

  if (error) return <LoadError message={error} onRetry={onRetry} />;
  if (rows.length === 0) {
    return loading ? <QueueSkeleton /> : (
      <PageEmptyState icon={CalendarCheck} title="No leave requests waiting" description="New requests from chat agents appear here." />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="max-w-prose text-sm text-muted">
        Approving puts the agent&apos;s accounts for that shift on the overtime board, where every chat agent can claim them.
      </p>
      <ul className="flex flex-col gap-2">
        {rows.map(row => {
          const name = row.displayName ?? 'Unknown user';
          const day = formatDayLabelWithWeekday(toDayKey(row.occurrenceStart));
          const daysAway = Math.round((row.occurrenceStart - now) / 86_400_000);
          const what = `${name}'s ${row.leaveType} leave on ${day}`;
          return (
            <li key={row.leaveId} className="flex flex-wrap items-start gap-3 rounded-2xl bg-surface p-4">
              <UserAvatar name={name} photoURL={row.photoURL} />
              <div className="flex min-w-0 flex-1 basis-64 flex-col gap-1">
                <p className="text-sm"><span className="font-medium">{name}</span> <span className="text-muted">· {row.leaveType} leave</span></p>
                <p className="text-xs tabular-nums text-muted">
                  {day}
                  {daysAway >= 0 && ` · ${daysAway === 0 ? 'today' : `in ${pluralise(daysAway, 'day')}`}`}
                  {' · asked '}{formatRelative(row.requestedAt)}
                </p>
                {/* The whole basis of the decision, so never cut short. */}
                {row.reason && <p className="max-w-prose whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{row.reason}</p>}
              </div>
              <div className="ml-auto flex gap-2">
                <Button
                  size="sm" variant="secondary" aria-label={`Deny ${what}`} isDisabled={busy !== null}
                  isPending={busy?.id === row.leaveId && busy.action === 'deny'} onPress={() => void resolve(row, 'deny')}
                >
                  Deny
                </Button>
                <Button
                  size="sm" aria-label={`Approve ${what}`} isDisabled={busy !== null}
                  isPending={busy?.id === row.leaveId && busy.action === 'approve'} onPress={() => void resolve(row, 'approve')}
                >
                  Approve
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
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
 * heading says so, because the claimants' loads are counted by company day.
 */
function OfferGroups({ groups, users, onChanged }: { groups: OfferGroup[]; users: AdminFullUser[]; onChanged: () => void }) {
  const { timezone } = useViewerTimezone();
  return (
    <div className="flex flex-col gap-4">
      {groups.map(group => {
        const localDay = localDayKey(group.start, timezone);
        return (
          <Card key={group.key}>
            <Card.Header>
              <Card.Title className="flex flex-wrap items-center gap-x-2 tabular-nums">
                {formatDayLabelWithWeekday(localDay)}
                <span className="font-normal text-muted">
                  {formatShiftWindow(group.start, (group.end - group.start) / 3_600_000, timezone)}
                  {localDay !== group.day && ` · counts as ${formatDayLabelWithWeekday(group.day)}`}
                </span>
              </Card.Title>
            </Card.Header>
            <Card.Content>
              <ul className="flex flex-col divide-y divide-separator">
                {group.offers.map(offer => (
                  <li key={offer.offerId} className="py-3 first:pt-0 last:pb-0">
                    <OfferRow offer={offer} users={users} onChanged={onChanged} hideDay />
                  </li>
                ))}
              </ul>
            </Card.Content>
          </Card>
        );
      })}
    </div>
  );
}

// ─── Offer row ───────────────────────────────────────────────────────

function OfferRow({ offer, users, onChanged, hideDay = false }: {
  offer: CoverageOfferRow;
  users: AdminFullUser[];
  onChanged: () => void;
  /** The group heading above already gives the date. */
  hideDay?: boolean;
}) {
  const authFetch = useAuthFetch();
  const [busy, setBusy] = useState(false);
  const isAssigned = offer.status === 'assigned';

  // Claimants first: the people who put their names down should not have to be
  // hunted for in an alphabetical list of the whole team.
  const candidates = useMemo<PickerPerson[]>(() => {
    const claimants = new Set(offer.claims?.map(c => c.userId));
    return users
      .filter(u => !u.isArchived && u.groups?.includes('CA') && u.uid !== offer.originalUserId)
      .map(u => ({
        uid: u.uid, displayName: u.displayName ?? u.uid, photoURL: u.photoURL, workEmail: u.workEmail,
        detail: claimants.has(u.uid) ? 'Claimed this' : undefined,
      }))
      .sort((a, b) => Number(!!b.detail) - Number(!!a.detail) || a.displayName.localeCompare(b.displayName));
  }, [users, offer]);

  async function run(work: () => Promise<void>, fallback: string) {
    setBusy(true);
    try {
      await work();
      onChanged();
    } catch (err) {
      // The server says why when it refuses, e.g. payroll has closed on the month.
      failure(err, fallback);
    } finally {
      setBusy(false);
    }
  }

  const assign = (userId: string) => run(async () => {
    const result = (await authFetch('/api/ca-coverage/assign', {
      method: 'POST',
      body: JSON.stringify({ offerId: offer.offerId, userId }),
    })) as { inShift: boolean; merged: boolean; lateCover?: boolean };
    toast.success(`${offer.creatorName} assigned`, {
      description: result.lateCover
        ? result.inShift
          ? 'The sales move to them on the next sync.'
          : 'The sales move to them on the next sync, and the hours come from what they tracked.'
        : result.inShift
          ? 'Inside their own shift: sales only, hours unchanged.'
          : result.merged
            ? 'Added to their overtime shift. The hourly rate now includes the extra account.'
            : 'Overtime shift created: paid hours plus the sales.',
    });
  }, UNREACHABLE);

  const release = (cancel: boolean) => run(async () => {
    await authFetch(`/api/ca-coverage/assign?offerId=${encodeURIComponent(offer.offerId)}${cancel ? '&cancel=true' : ''}`, { method: 'DELETE' });
    toast.success(cancel ? 'Withdrawn from the board' : 'Put back on the board');
  }, UNREACHABLE);

  return (
    <div className="flex flex-wrap items-start gap-3">
      <div className="flex min-w-0 flex-1 basis-64 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
          <CreatorChip creatorId={offer.creatorId} name={offer.creatorName} />
          {!hideDay && <span className="tabular-nums">{formatDayLabelWithWeekday(offer.day)}</span>}
          {offer.originalUserName && <span>Released by {offer.originalUserName}</span>}
        </div>
        {isAssigned ? (
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <span><span className="text-muted">Covered by</span> <span className="font-medium">{offer.assignedToName ?? 'Unknown'}</span></span>
            <Chip size="sm" variant="soft" color={offer.assignedInShift ? 'default' : 'success'}>
              {offer.assignedInShift ? 'Sales only' : 'Paid hours + sales'}
            </Chip>
          </p>
        ) : offer.claimCount > 0 ? (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
            Claimed by
            {offer.claims?.map(claim => (
              <Claimant
                key={claim.userId} claim={claim} day={offer.day} creatorName={offer.creatorName}
                photoURL={users.find(u => u.uid === claim.userId)?.photoURL ?? null}
                isDisabled={busy} onAssign={() => void assign(claim.userId)}
              />
            )) ?? pluralise(offer.claimCount, 'agent')}
          </div>
        ) : (
          <p className="flex items-center gap-1.5 text-xs text-warning-soft-foreground">
            <TriangleAlert className="size-3.5" aria-hidden /> Nobody has claimed this yet
          </p>
        )}
      </div>

      <div className="ml-auto flex items-center gap-2">
        {isAssigned ? (
          <Tooltip>
            <Button size="sm" variant="secondary" isPending={busy} aria-label={`Unassign ${offer.creatorName}`} onPress={() => void release(false)}>
              <RotateCcw aria-hidden /> Unassign
            </Button>
            <Tooltip.Content className="max-w-60">Deletes the shift this created and puts the account back on the board.</Tooltip.Content>
          </Tooltip>
        ) : (
          <>
            <PersonPicker
              selectionMode="single" label={`Assign ${offer.creatorName} to`} placeholder="Assign to…" className="w-52"
              people={candidates} value={null} isDisabled={busy} onChange={uid => { if (uid) void assign(uid); }}
            />
            <Tooltip>
              <Button isIconOnly size="sm" variant="ghost" isDisabled={busy} aria-label={`Withdraw ${offer.creatorName} from the board`} onPress={() => void release(true)}>
                <X aria-hidden />
              </Button>
              <Tooltip.Content>Withdraw: nobody needs to cover this</Tooltip.Content>
            </Tooltip>
          </>
        )}
      </div>
    </div>
  );
}

// ─── Claimant ────────────────────────────────────────────────────────

type Claim = NonNullable<CoverageOfferRow['claims']>[number];

const SHIFT_KIND_LABEL: Record<ClaimantLoad['shifts'][number]['kind'], string | null> = {
  regular: null,
  overtime: 'Overtime shift',
  cover: 'Cover record, sales only',
};

/**
 * One claimant, with what they already carry that day. The account count is on
 * the button itself: it is the figure an admin compares claimants by. Pressing
 * opens the detail behind it, with the assignment itself at the foot.
 *
 * There is no account cap to flag (removed 2026-10-20). The load is shown so the
 * admin can weigh claimants, not to enforce a limit.
 */
function Claimant({ claim, day, creatorName, photoURL, isDisabled, onAssign }: {
  claim: Claim;
  day: string;
  creatorName: string;
  photoURL: string | null;
  isDisabled: boolean;
  onAssign: () => void;
}) {
  const { timezone } = useViewerTimezone();
  const load = claim.load;
  const face = <UserAvatar name={claim.displayName} photoURL={photoURL} className="size-5 text-[10px]" />;
  if (!load) return <Chip size="sm">{claim.displayName}</Chip>;

  return (
    <Popover>
      <Button size="sm" variant="secondary" className="h-7 gap-1.5 pl-1 pr-2.5 text-xs">
        {face}{claim.displayName}
        <span className="tabular-nums text-muted">{pluralise(load.accountCount, 'account')}</span>
      </Button>
      <Popover.Content placement="bottom start" className="w-80">
        <Popover.Dialog className="flex flex-col gap-4">
          <div>
            <Popover.Heading>{claim.displayName}</Popover.Heading>
            <p className="text-xs tabular-nums text-muted">
              {pluralise(load.accountCount, 'account')} on {formatDayLabelWithWeekday(day)} · claimed {formatRelative(claim.claimedAt)}
            </p>
          </div>

          <div className="rounded-xl bg-default p-3 text-xs">
            <p className="font-medium">{load.inShift ? 'Inside their own shift: sales only' : 'Outside their hours: paid overtime'}</p>
            <p className="mt-0.5 tabular-nums text-muted">
              Would be on {pluralise(load.projected, 'account')}{load.alsoClaimedCreatorIds.length > 0 && ', counting their other claims'}
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <p className="text-xs font-medium text-muted">Shifts that day</p>
            {load.shifts.length === 0 ? <p className="text-xs">No shift that day.</p> : (
              <ul className="flex flex-col gap-2">
                {load.shifts.map(shift => {
                  const kind = SHIFT_KIND_LABEL[shift.kind];
                  const overtime = shift.overtimeCreatorIds.length;
                  return (
                    <li key={`${shift.start}-${shift.end}`} className="flex flex-col gap-1">
                      <p className="flex flex-wrap items-center gap-x-1.5 text-xs tabular-nums">
                        <Clock className="size-3 text-muted" aria-hidden />
                        {formatShiftWindow(shift.start, (shift.end - shift.start) / 3_600_000, timezone)}
                        {kind && <span className="text-muted">· {kind}</span>}
                        {/* The ring's meaning, in words. A wholly overtime shift already says it. */}
                        {shift.kind === 'regular' && overtime > 0 && <span className="text-warning-soft-foreground">· {overtime} overtime</span>}
                      </p>
                      <CreatorChipList creatorIds={shift.creatorIds} overtimeIds={shift.overtimeCreatorIds} size="xs" emptyLabel="No accounts assigned" />
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {load.alsoClaimedCreatorIds.length > 0 && (
            <div className="flex flex-col gap-1">
              <p className="text-xs font-medium text-muted">Also claimed that day</p>
              <CreatorChipList creatorIds={load.alsoClaimedCreatorIds} size="xs" />
            </div>
          )}
          {claim.note && <p className="text-xs [overflow-wrap:anywhere]"><span className="text-muted">Note:</span> {claim.note}</p>}

          <Button size="sm" fullWidth slot="close" isDisabled={isDisabled} onPress={onAssign}>Assign {creatorName}</Button>
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
}
