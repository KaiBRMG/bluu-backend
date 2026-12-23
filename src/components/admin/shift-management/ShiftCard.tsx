'use client';

import { useState } from 'react';
import { Button, Popover, toast } from '@heroui/react';
// A shift is a card that opens, not a HeroUI button.
import { Button as CardButton } from 'react-aria-components';
import type { ExpandedShift } from '@/lib/utils/recurrence';
import type { ShiftUser } from '@/hooks/useShifts';
import { invalidateShiftCalendarCache } from '@/hooks/useShiftCalendar';
import { invalidateLeaveRequestsCache } from '@/hooks/useLeaveRequests';
import { useNow } from '@/hooks/useNow';
import { useAuth } from '@/components/AuthProvider';
import { CreatorChipList } from '@/components/creators/CreatorChip';
import { splitShiftAccounts } from '@/lib/salary/shiftAccounts';
import { formatClock } from '@/lib/shiftOverview';
import { getShiftColor } from '@/lib/utils/avatar';

function formatWorked(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

const ATTENDANCE = {
  'on-time': { dot: 'bg-success', label: 'On time' },
  late: { dot: 'bg-warning', label: 'Late' },
  absent: { dot: 'bg-danger', label: 'Absent' },
} as const;

const LEAVE = {
  pending: { dot: 'bg-warning', label: 'Leave requested' },
  approved: { dot: 'bg-success', label: 'Leave approved' },
  denied: { dot: 'bg-danger', label: 'Leave denied' },
} as const;

function Mark({ dot, label }: { dot: string; label: string }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-xs">
      <span aria-hidden className={`size-1.5 shrink-0 rounded-full ${dot}`} />
      <span className="truncate">{label}</span>
    </span>
  );
}

interface ShiftCardProps {
  shift: ExpandedShift;
  user: ShiftUser;
  /** The admin's timezone — times are displayed in it. */
  viewerTimezone: string;
  onPress: () => void;
  onLeaveAction: () => void;
}

/** One shift on the roster. The card opens it; a leave request on it is its own button. */
export default function ShiftCard({ shift, user, viewerTimezone, onPress, onLeaveAction }: ShiftCardProps) {
  const { user: authUser } = useAuth();
  const [isActioning, setIsActioning] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);

  const now = useNow();
  const isPast = shift.occurrenceEnd <= now;
  const isFuture = shift.occurrenceStart > now;
  const color = getShiftColor(user.uid);

  // Accounts worked as overtime *inside* this shift: the agent keeps the sales
  // but the wage tier is counted without them (ca-salary.md §6) — unless the
  // whole assignment is overtime, in which case this is an overtime shift and
  // pays on all of it.
  const accounts = splitShiftAccounts(shift.creatorIds, shift.overtimeCreatorIds);
  // Either door to an overtime shift: assigned from the coverage board, or
  // built by hand here with every account marked. They pay the same, so they
  // must not read differently on the grid.
  const isOvertimeShift = (shift.isOvertime ?? false) || accounts.isFullyOvertime;
  const overtimeCount = accounts.overtimeIds.length;
  const overtime = isOvertimeShift
    ? {
        text: 'OT',
        title: shift.paysWage === false
          ? 'Covering inside an existing shift — sales only, no extra hours'
          : 'Overtime — paid hours plus the sales',
      }
    : overtimeCount > 0
      ? {
          // The count that actually pays, when it differs from the count of faces.
          text: `+${overtimeCount} OT`,
          title: `${overtimeCount} account${overtimeCount === 1 ? '' : 's'} worked as overtime inside this shift — sales only, no extra pay. Paid on ${accounts.paidIds.length} account${accounts.paidIds.length === 1 ? '' : 's'}.`,
        }
      : null;

  const attendance = !isFuture && shift.attendanceStatus ? ATTENDANCE[shift.attendanceStatus] : null;
  const leave = shift.leaveRequest;

  async function handleLeaveAction(action: 'approve' | 'deny') {
    if (!authUser || !shift.leaveRequest) return;
    setIsActioning(true);
    try {
      const idToken = await authUser.getIdToken();
      const res = await fetch(`/api/shifts/leave/${shift.leaveRequest.leaveId}/approve`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });

      // Checked, and the server's own message shown. This used to be
      // fire-and-forget, which was survivable while approval could not fail on
      // anything an admin controls. It can now: approving leave an agent has no
      // balance for is refused with a 409 naming the fix, and a refusal this
      // surface swallowed would look exactly like a success — the shift simply
      // staying on the roster, which is also what a successful *denial* looks
      // like. `useAdminLeaveQueue` already does this; this is the second call
      // site, and the one that gets forgotten (ca-salary.md §6).
      if (!res.ok) {
        let message = `Could not ${action} this request (${res.status})`;
        try {
          const body = await res.json();
          if (body?.error) message = body.error;
        } catch {
          /* keep the status-based message */
        }
        toast.danger(message);
        return;
      }

      // Approving released this occurrence, which changes the *agent's* roster —
      // and their dashboard caches it under a key this grid otherwise never
      // touches. `onLeaveAction` only refreshes the admin week view, so without
      // this the shift stayed on their calendar while the accounts it released
      // showed up on the overtime board immediately (that board caches nothing).
      // Reaches this tab only; other renderers revalidate on focus.
      invalidateShiftCalendarCache(shift.userId);
      invalidateLeaveRequestsCache(shift.userId);
      setLeaveOpen(false);
      onLeaveAction();
    } catch (err) {
      console.error('[ShiftCard] leave action failed', err);
      // A thrown request is a network failure, and an admin who saw nothing
      // happen would click again. The console alone was never the audience.
      toast.danger(`Could not ${action} this request. Check your connection and try again.`);
    } finally {
      setIsActioning(false);
    }
  }

  return (
    <div
      className="rounded-xl border"
      style={{
        background: `color-mix(in srgb, ${color} ${isFuture ? 12 : 20}%, transparent)`,
        borderColor: `color-mix(in srgb, ${color} ${isFuture ? 30 : 45}%, transparent)`,
      }}
    >
      {leave && (
        <Popover isOpen={leaveOpen} onOpenChange={setLeaveOpen}>
          <Button size="sm" variant="ghost" fullWidth className="h-7 justify-start px-2 font-normal">
            <Mark {...LEAVE[leave.status]} />
          </Button>
          <Popover.Content placement="top start">
            <Popover.Dialog className="flex w-56 flex-col gap-3">
              <div>
                <Popover.Heading>{LEAVE[leave.status].label}</Popover.Heading>
                <p className="text-sm text-muted">{leave.leaveType === 'paid' ? 'Paid leave' : 'Unpaid leave'}</p>
              </div>
              <div className="flex gap-2">
                {leave.status !== 'approved' && (
                  <Button size="sm" isPending={isActioning} onPress={() => void handleLeaveAction('approve')}>Approve</Button>
                )}
                {leave.status !== 'denied' && (
                  <Button size="sm" variant="danger-soft" isPending={isActioning} onPress={() => void handleLeaveAction('deny')}>Deny</Button>
                )}
              </div>
            </Popover.Dialog>
          </Popover.Content>
        </Popover>
      )}
      <CardButton
        onPress={onPress}
        className="flex w-full cursor-pointer flex-col items-start gap-1 rounded-xl px-2 py-1.5 text-left text-xs outline-none transition-colors hover:bg-default/40 data-[focus-visible]:ring-2 data-[focus-visible]:ring-focus"
      >
        {attendance && <Mark {...attendance} />}
        <span className="tabular-nums">
          <span className="sr-only">Edit shift, </span>
          {formatClock(shift.occurrenceStart, viewerTimezone)} – {formatClock(shift.occurrenceEnd, viewerTimezone)}
        </span>
        {/* The accounts set the agent's hourly rate, so they belong on the card an
            admin reads the week from. Overtime ones wear a ring; the words say
            which rate the shift is on. */}
        {(shift.creatorIds?.length ?? 0) > 0 && (
          <span className="flex flex-wrap items-center gap-1">
            {overtime && (
              <span title={overtime.title} className="font-medium text-warning-soft-foreground">{overtime.text}</span>
            )}
            {/* The raw field, not a derived subset: `CreatorChipList` is memoised
                and a fresh array every render would defeat it. */}
            <CreatorChipList
              creatorIds={shift.creatorIds!}
              overtimeIds={shift.overtimeCreatorIds}
              max={4}
              size="xs"
              avatarOnly
            />
          </span>
        )}
        {isPast && shift.timeWorkedSeconds !== null && (
          <span className="tabular-nums text-muted">Worked {formatWorked(shift.timeWorkedSeconds)}</span>
        )}
      </CardButton>
    </div>
  );
}
