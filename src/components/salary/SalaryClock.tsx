'use client';

import { AttrChip } from '@/components/analytics/analyticsUi';
import { Hint } from '@/components/Hint';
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
