'use client';

import type { ReactNode } from 'react';
import { Tooltip } from '@heroui/react';
import { AttrChip } from '@/components/analytics/analyticsUi';
import { formatDayLabel, formatDayLabelWithWeekday } from '@/lib/salary/salaryDate';
import {
  formatSaleDateTime,
  formatSaleDateTimeInSalaryZone,
  formatShiftWindow,
  formatShiftWindowInSalaryZone,
  formatZoneOffset,
  localDayKey,
  readsSalaryClock,
} from '@/lib/salary/salaryFormat';
import { cn } from '@/lib/utils';

/**
 * The two clocks on the salary surfaces, made explicit.
 *
 * Pay is bucketed by **salary day** — midnight to midnight SAST for every agent
 * (ca-salary.md §7) — while clock times render in the reader's own timezone.
 * For an agent outside UTC+2 the two disagree: a tip at 23:30 SAST is "5:30 AM
 * the next day" on a UTC+8 clock but still counts on the SAST day. Every time
 * on these surfaces therefore says which clock it is, and a sale whose local
 * date differs from its salary day says so in the row, not only on hover.
 */

/** Declared once so every surface explains the boundary in the same words. */
export const SALARY_DAY_HINT =
  'Salary days run midnight to midnight SAST (UTC+2) for every agent, wherever they are. A shift is paid on the day it starts; each sale counts on the SAST day it happened.';

/** Something that explains itself on hover or keyboard focus. The trigger is a `div`: never put it in a `p`. */
export function Hint({ hint, children, className }: { hint: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Tooltip delay={0}>
      <Tooltip.Trigger className={cn('inline-flex cursor-help items-center gap-1.5 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-focus', className)}>
        {children}
      </Tooltip.Trigger>
      <Tooltip.Content className="max-w-72">{hint}</Tooltip.Content>
    </Tooltip>
  );
}

/** A column label with a dotted underline that explains itself. */
export function HintedLabel({ label, hint, className }: { label: ReactNode; hint: string; className?: string }) {
  return <Hint hint={hint} className={cn('border-b border-dotted border-muted', className)}>{label}</Hint>;
}

/** The ledger's "When" cell: local time, plus the salary day when the two differ. */
export function SaleWhen({ occurredAt, day, timezone }: { occurredAt: string; day: string; timezone: string }) {
  const ms = Date.parse(occurredAt);
  const local = formatSaleDateTime(occurredAt, timezone);
  const sameClock = readsSalaryClock(ms, timezone);

  return (
    <Hint
      hint={
        <>
          {sameClock ? (
            <p>{local} — your time, which is also SAST.</p>
          ) : (
            <>
              <p>Your time ({formatZoneOffset(ms, timezone)}): {local}</p>
              <p>SAST (GMT+2): {formatSaleDateTimeInSalaryZone(occurredAt)}</p>
            </>
          )}
          <p className="mt-1">Counts toward salary day {formatDayLabelWithWeekday(day)}.</p>
        </>
      }
    >
      {local}
      {!sameClock && localDayKey(ms, timezone) !== day && <AttrChip>Counts {formatDayLabel(day)}</AttrChip>}
    </Hint>
  );
}

/** A shift's scheduled window in the reader's time, with the roster's SAST window on hover. */
export function ShiftWindow({ startMs, scheduledHours, timezone }: {
  startMs: number;
  scheduledHours: number;
  timezone: string;
}) {
  const local = formatShiftWindow(startMs, scheduledHours, timezone);
  if (!local) return null;

  return (
    <Hint
      className="tabular-nums"
      hint={
        <>
          {readsSalaryClock(startMs, timezone) ? (
            <p>Your time, which is also SAST.</p>
          ) : (
            <>
              <p>Your time ({formatZoneOffset(startMs, timezone)}).</p>
              <p>SAST (GMT+2): {formatShiftWindowInSalaryZone(startMs, scheduledHours)}</p>
            </>
          )}
          <p className="mt-1">Paid on the SAST day the shift starts.</p>
        </>
      }
    >
      {local}
    </Hint>
  );
}
