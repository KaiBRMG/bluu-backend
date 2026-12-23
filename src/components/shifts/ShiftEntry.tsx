'use client';

import { useState } from 'react';
import { CalendarX2, Plus, X } from 'lucide-react';
import { Button, Tooltip } from '@heroui/react';
import { CreatorChipList } from '@/components/creators/CreatorChip';
import { Hint } from '@/components/salary/SalaryClock';
import type { LeaveRequest } from '@/hooks/useLeaveRequests';
import { isWithinRequestWindow } from '@/lib/leave/leaveBalance';
import { formatDayLabelWithWeekday } from '@/lib/salary/salaryDate';
import { formatHours, pluralise } from '@/lib/salary/salaryFormat';
import { splitShiftAccounts } from '@/lib/salary/shiftAccounts';
import { cn } from '@/lib/utils';
import type { ExpandedShift } from '@/lib/utils/recurrence';
import type { LeaveTarget } from './RequestLeaveDialog';

/** Shared, so `CreatorChipList`'s memo survives a shift with no accounts. */
const NO_IDS: string[] = [];

/** Declared once so the visible and the announced text cannot drift apart. */
const COVER_EXPLANATION = 'Extra account inside your existing shift. You keep the sales; your hours are unchanged.';
const PARTLY_OVERTIME_EXPLANATION =
  'Worked as overtime inside this shift. You keep the sales, but your hourly rate is still set by your regular accounts only.';
const FULL_OVERTIME_EXPLANATION =
  'An overtime shift — every account on it is overtime, so it pays hourly on all of them, plus the sales.';

/**
 * A single shift on the roster: its hours, its accounts, what it pays, and any
 * leave attached to it.
 *
 * **One component, two densities.** The week has a full-width row and the month a
 * ~120px cell, but leave, in-shift cover and pay must mean the same in both. `dense`
 * is the *only* thing it branches on: what a shift means belongs here, never in a
 * layout branch.
 */
export function ShiftEntry({ shift, day, dense, leave, leaveBlocked, now, formatTime, onRequestLeave, onCancelLeave }: {
  shift: ExpandedShift;
  day: string;
  dense: boolean;
  leave: LeaveRequest | null;
  /** The leave list failed to load, so "no leave on this shift" is not known. */
  leaveBlocked: boolean;
  now: number;
  formatTime: (ms: number) => string;
  onRequestLeave: (target: LeaveTarget) => void;
  onCancelLeave: (leaveId: string) => Promise<void>;
}) {
  const paysWage = shift.paysWage ?? true;
  const ids = shift.creatorIds ?? NO_IDS;

  // Beside regular accounts, an overtime one is worked for the sales only; on a
  // shift that is nothing else, it pays like any other.
  const { overtimeIds, paidIds, isFullyOvertime } = splitShiftAccounts(ids, shift.overtimeCreatorIds);
  const partlyOvertime = paysWage && overtimeIds.length > 0 && !isFullyOvertime;
  const fullOvertime = paysWage && isFullyOvertime;
  const paidOn = `paid on ${pluralise(paidIds.length, 'account')}`;

  // Offered until the shift starts: the notice period is guidance, not a gate. Not
  // on an in-shift cover (no hours of its own to take off), not while the leave list
  // is unreadable ("unknown" must not render as "none"), and only for this salary
  // month and next, which is all the server accepts.
  const canRequestLeave =
    paysWage && !leave && !leaveBlocked && shift.occurrenceStart > now && isWithinRequestWindow(shift.occurrenceStart, now);

  const length = formatHours((shift.occurrenceEnd - shift.occurrenceStart) / 3_600_000);
  const start = formatTime(shift.occurrenceStart);
  const range = `${start} – ${formatTime(shift.occurrenceEnd)}`;

  return (
    <div className={cn('flex flex-col', dense ? 'gap-1' : 'gap-1.5')}>
      {/* An in-shift cover has no hours of its own, so a time would misstate what it pays. */}
      {paysWage ? (
        <div className={cn('flex min-w-0 items-center gap-1.5 tabular-nums', dense ? 'text-xs' : 'text-sm')}>
          {(shift.isOvertime || fullOvertime) && <Plus className="size-3.5 shrink-0 text-warning" aria-hidden />}
          {/* The length decides the pay, so in a narrow cell the start gives way first. */}
          <span className="min-w-0 truncate font-medium" aria-hidden={dense}>{dense ? start : range}</span>
          {dense && <span className="sr-only">{range}</span>}
          <span className="shrink-0 text-muted">{length}</span>
          {canRequestLeave && (
            <Tooltip delay={300}>
              <Button
                isIconOnly size="sm" variant="ghost"
                className={cn('ml-auto shrink-0 text-muted', dense && '-my-1 size-6 min-w-6')}
                aria-label={`Request time off for ${formatDayLabelWithWeekday(day)}`}
                onPress={() => onRequestLeave({ shiftId: shift.shiftId, occurrenceStart: shift.occurrenceStart })}
              >
                <CalendarX2 className={dense ? 'size-3.5' : 'size-4'} aria-hidden />
              </Button>
              <Tooltip.Content>Request time off</Tooltip.Content>
            </Tooltip>
          )}
        </div>
      ) : dense ? (
        <Hint hint={COVER_EXPLANATION} className="w-fit gap-1 text-xs text-warning">
          <Plus className="size-3 shrink-0" aria-hidden /> Cover
          <span className="sr-only">{COVER_EXPLANATION}</span>
        </Hint>
      ) : (
        <p className="flex items-center gap-1.5 text-sm font-medium text-warning"><Plus className="size-3.5 shrink-0" aria-hidden /> Cover</p>
      )}

      {/* A row names the accounts; a cell has room for faces only. Ringed faces are overtime, and the line below says so. */}
      <CreatorChipList
        creatorIds={ids}
        // The raw field, not the split: a new array each render would defeat the memo.
        overtimeIds={shift.overtimeCreatorIds}
        max={dense ? 4 : 6}
        size="xs"
        avatarOnly={dense}
        emptyLabel={paysWage ? 'No accounts yet' : undefined}
      />

      {(partlyOvertime || fullOvertime) && (
        <p className="text-xs text-warning">
          {fullOvertime ? 'Overtime shift' : `${overtimeIds.length} overtime`}
          {partlyOvertime && !dense && <span className="text-muted"> · {paidOn}</span>}
          {/* Not a hover: a card over a day cell hides the week the agent came to read. */}
          {dense && <span className="sr-only"> {fullOvertime ? FULL_OVERTIME_EXPLANATION : `${PARTLY_OVERTIME_EXPLANATION} ${paidOn}.`}</span>}
        </p>
      )}
      {/* The rules that decide what a shift pays are said outright wherever there is room. */}
      {!dense && (!paysWage || partlyOvertime || fullOvertime) && (
        <p className="max-w-prose text-xs text-muted">
          {!paysWage ? COVER_EXPLANATION : fullOvertime ? FULL_OVERTIME_EXPLANATION : PARTLY_OVERTIME_EXPLANATION}
        </p>
      )}

      {leave && <LeaveStatus leave={leave} dense={dense} onCancel={() => onCancelLeave(leave.leaveId)} />}
    </div>
  );
}

const LEAVE_STATUS = {
  pending: { label: 'Off — pending', className: 'text-warning' },
  approved: { label: 'Off', className: 'text-success' },
  denied: { label: 'Off — denied', className: 'text-danger-soft-foreground' },
} as const;

/** What happened to a leave request, in words. A pending one can still be withdrawn. */
function LeaveStatus({ leave, dense, onCancel }: { leave: LeaveRequest; dense: boolean; onCancel: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const { label, className } = LEAVE_STATUS[leave.status];
  const detail = `${leave.leaveType === 'paid' ? 'Paid' : 'Unpaid'} leave${leave.reason ? ` — ${leave.reason}` : ''}`;

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1 text-xs font-medium">
      {dense ? (
        <Hint hint={detail} className={className}>{label}<span className="sr-only"> · {detail}</span></Hint>
      ) : (
        <span className={className}>{label}<span className="font-normal text-muted"> · {detail}</span></span>
      )}
      {leave.status === 'pending' && (
        <Tooltip delay={300}>
          <Button
            isIconOnly size="sm" variant="ghost" className="size-6 min-w-6 text-muted"
            aria-label="Withdraw this leave request"
            isPending={busy}
            onPress={() => { setBusy(true); void onCancel().finally(() => setBusy(false)); }}
          >
            <X className="size-3.5" aria-hidden />
          </Button>
          <Tooltip.Content>Withdraw request</Tooltip.Content>
        </Tooltip>
      )}
    </div>
  );
}
