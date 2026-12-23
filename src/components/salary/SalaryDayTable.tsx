'use client';

import { useState } from 'react';
import { AlertTriangle, ChevronRight, Pencil, StickyNote } from 'lucide-react';
import { Button } from '@heroui/react';
import { AttrChip, BasisTag } from '@/components/analytics/analyticsUi';
import { CreatorChipList } from '@/components/creators/CreatorChip';
import { PlainTable } from '@/components/tables/PlainTable';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import { Hint, HintedLabel } from '@/components/Hint';
import { SALARY_DAY_HINT, ShiftWindow } from './SalaryClock';
import { SalaryCellEditor } from './SalaryCellEditor';
import { formatDayLabelWithWeekday, currentDayKey } from '@/lib/salary/salaryDate';
import { splitShiftAccounts } from '@/lib/salary/shiftAccounts';
import {
  formatHours,
  formatPercent,
  formatSalaryField,
  formatUsd,
  pluralise,
  signedMoneyClass,
} from '@/lib/salary/salaryFormat';
import type {
  SalaryDayResult,
  SalaryMonthResult,
  SalaryOverrideField,
  SalaryShiftBreakdown,
} from '@/lib/salary/salaryTypes';
import { cn } from '@/lib/utils';

/**
 * The month grid — one row per calendar day, exactly like the sheet it replaces.
 *
 * The same component serves the agent (read-only) and payroll (`editable`).
 * Two components for one table is how the two drift apart, and this is a table
 * where a drift means an agent and an admin reading different numbers.
 *
 * ## Why every day is a row
 *
 * Days with no activity still render. The spreadsheet had a row per date and
 * people read down it by date; collapsing empty days would make the 14th sit
 * where the 11th should be, and "did I not work, or is the data missing" is
 * exactly the question this table exists to answer. Empty rows are dimmed, not
 * absent.
 *
 * ## The two marks
 *
 * A **pencil** means an admin replaced that figure; its tooltip carries who,
 * when, why, and what the system had computed. A **warning triangle** on the row
 * means sales landed on a day with no shift on record — the hours (and so the
 * wage) could not be derived, which is a data problem, not a zero.
 *
 * Beside them, greyscale attribute chips: `OT` for overtime, and **Paid leave**
 * / **Unpaid leave** for a day with approved leave (`day.leave`, attached on
 * read by `buildSalaryMonth`). Sales made during a leave shift are not on the
 * row at all, and paid leave pays as a `paidLeave` shift — expand the day to
 * see the 8 hours and whose accounts they were rated on.
 *
 * ## Multi-shift days expand
 *
 * `Accts` and `$/hr` are **day-level roll-ups**, and on a day with more than one
 * shift neither is a figure anyone was paid: accounts is the *union* of the
 * shifts' creators (so a regular shift of 4 plus an overtime shift of 3 sharing
 * 2 creators reads `5`), and the rate is the hours-weighted *blend* of the
 * shifts' own rates (`$3.50` + `$4.50` → `~$3.99`). Under the default
 * `per-shift` rate basis each shift is priced on its own accounts and the day's
 * pay is their sum — so the two columns sit next to each other looking like an
 * arithmetic error, which is exactly how this was reported.
 *
 * The fix is disclosure, not a different number: the roll-ups are still correct
 * summaries and the wage still reconciles against them. A chevron on the date
 * opens one sub-row per shift carrying its own accounts, rate, hours and pay,
 * and a blended rate is prefixed `~` so it reads as a summary rather than a
 * rate. Collapsed is the default and a single-shift day gets no chevron at all,
 * so the one-row-per-date scan above is untouched.
 */

interface SalaryDayTableProps {
  month: SalaryMonthResult;
  editable?: boolean;
  /** Required when `editable` — the agent whose days these are. */
  userId?: string;
  onMonthChange?: (next: SalaryMonthResult) => void;
  /** Opens the day's individual sales. */
  onInspectDay?: (day: string) => void;
}

/** Declared once so the tooltip and its screen-reader text cannot drift apart. */
const MISSING_SHIFT_EXPLANATION =
  'Sales landed on this day but no shift is on record, so hours and hourly pay could not be worked out.';

// A column named only by its basis is labelled by the tag alone.
const COLUMNS: Array<{ key: string; label: string; field?: SalaryOverrideField; hint?: string; basis?: 'gross' | 'net' }> = [
  { key: 'day', label: 'Date', hint: SALARY_DAY_HINT },
  { key: 'gross', label: 'Gross', basis: 'gross', field: 'grossEarnings', hint: 'Gross — total sales for the day, reversals deducted.' },
  { key: 'net', label: 'Net', basis: 'net', hint: 'Net — gross less the platform deduction. Commission is paid on this.' },
  {
    key: 'pct',
    label: 'Comm. %',
    field: 'commissionPercent',
    hint: 'The commission rate this day earned, from your month-to-date gross that day. A day keeps its rate.',
  },
  { key: 'commission', label: 'Commission', field: 'commission' },
  { key: 'hours', label: 'Hours', field: 'hours', hint: 'Tracked time plus the grace period, capped at the shift length.' },
  {
    key: 'accounts',
    label: 'Accts',
    field: 'accountCount',
    hint: 'Distinct creator accounts worked. Each shift is rated on its own accounts — expand a date to see the split.',
  },
  {
    key: 'rate',
    label: '$/hr',
    field: 'hourlyRate',
    hint: 'The hourly rate. A day with more than one shift shows the blended average (~), not a rate that was paid.',
  },
  { key: 'wage', label: 'Hourly pay', field: 'wage' },
  { key: 'salary', label: 'Salary', field: 'salary' },
];

export function SalaryDayTable({
  month,
  editable = false,
  userId,
  onMonthChange,
  onInspectDay,
}: SalaryDayTableProps) {
  const [openCell, setOpenCell] = useState<string | null>(null);
  // Read once and passed down rather than called per row: `useUserData` is a
  // context read, so thirty subscriptions would be thirty consumers re-rendering
  // on every write to the user doc for a value that changes about never.
  const { timezone } = useViewerTimezone();
  const today = currentDayKey();
  const locked = month.status === 'finalized';
  const canEdit = editable && !locked && !!userId;

  return (
    <PlainTable
      aria-label="Daily salary breakdown. Each row is one calendar day; figures marked as edited were set by an administrator."
      className="[&_table]:min-w-2xl [&_td]:px-2 [&_td]:py-1.5 [&_tbody_th]:py-1.5 [&_thead_th:not(:first-child)]:px-2"
    >
      <thead className="table__header">
        <tr>
          {COLUMNS.map(column => (
            <th key={column.key} scope="col" className={cn('table__column whitespace-nowrap', column.key !== 'day' && 'text-right')}>
              {column.hint && column.basis ? (
                // The tag is the label; the tooltip is the hint, so the tag's own title is muted.
                <HintedLabel label={<BasisTag basis={column.basis} note="" />} hint={column.hint} className="border-b-0" />
              ) : column.hint ? (
                <HintedLabel label={column.label} hint={column.hint} />
              ) : (
                column.label
              )}
            </th>
          ))}
        </tr>
      </thead>

        <tbody className="table__body">
          {month.days.map(day => (
            <DayRow
              key={day.day}
              day={day}
              isToday={day.day === today}
              canEdit={canEdit}
              userId={userId}
              openCell={openCell}
              setOpenCell={setOpenCell}
              onMonthChange={onMonthChange}
              onInspectDay={onInspectDay}
              timezone={timezone}
            />
          ))}
        </tbody>

        <tfoot>
          <tr className="font-semibold tabular-nums">
            <th scope="row" className="px-4 py-3 text-left text-sm">Total</th>
            <Total className={signedMoneyClass(month.totals.grossEarnings)}>{formatUsd(month.totals.grossEarnings)}</Total>
            <Total>{formatUsd(month.totals.netEarnings)}</Total>
            <Total />
            <Total>{formatUsd(month.totals.commission)}</Total>
            <Total>{formatHours(month.totals.hours)}</Total>
            <Total />
            <Total />
            <Total>{formatUsd(month.totals.wage)}</Total>
            <Total>{formatUsd(month.totals.salary)}</Total>
          </tr>
        </tfoot>
    </PlainTable>
  );
}

function Total({ children = '—', className }: { children?: string; className?: string }) {
  return <td className={cn('whitespace-nowrap text-right text-sm', children === '—' && 'text-muted', className)}>{children}</td>;
}

// ─── Row ─────────────────────────────────────────────────────────────

function DayRow({
  day,
  isToday,
  canEdit,
  userId,
  openCell,
  setOpenCell,
  onMonthChange,
  onInspectDay,
  timezone,
}: {
  day: SalaryDayResult;
  isToday: boolean;
  canEdit: boolean;
  userId?: string;
  openCell: string | null;
  setOpenCell: (key: string | null) => void;
  onMonthChange?: (next: SalaryMonthResult) => void;
  onInspectDay?: (day: string) => void;
  timezone: string;
}) {
  const [expanded, setExpanded] = useState(false);

  const isEmpty = day.saleCount === 0 && day.hours === 0 && Object.keys(day.overrides).length === 0;

  // `shifts` has always been on `SalaryDayResult`, so every finalised month has
  // it — but a frozen month is replayed from stored JSON rather than recomputed,
  // so it is defended rather than trusted.
  const shifts = day.shifts ?? [];
  const payingShifts = shifts.filter(s => s.paysWage && s.payableHours > 0);
  const isBlendedRate = payingShifts.length > 1 && !day.overrides.hourlyRate;

  // A single ordinary shift tells you nothing the row does not already say, and
  // a chevron on every row is noise on a thirty-row table. Expansion is offered
  // only where the roll-up hides something: more than one shift, an overtime
  // shift, or in-shift cover (which adds accounts while paying no wage).
  const expandable =
    shifts.length > 1 ||
    shifts.some(s => s.isOvertime || s.paidLeave || !s.paysWage || (s.overtimeCreatorIds?.length ?? 0) > 0);
  // A hand-built overtime shift carries no `isOvertime` flag — it is overtime
  // because every account on it is. The header badge has to agree with the
  // sub-row's own label, or the same shift is two different kinds on one screen.
  const hasOvertime = shifts.some(
    s => s.isOvertime || splitShiftAccounts(s.creatorIds, s.overtimeCreatorIds).isFullyOvertime,
  );

  const cell = (
    key: string,
    field: SalaryOverrideField | undefined,
    display: string,
    rawValue: number,
    className?: string,
    titleText?: string,
  ) => {
    const override = field ? day.overrides[field] : undefined;
    const cellKey = `${day.day}:${key}`;

    // The pencil carries "edited"; the figure itself stays in the text colour.
    const content = (
      <span className={cn('tabular-nums', className)} title={titleText}>
        {display}
        {titleText && <span className="sr-only"> — {titleText}</span>}
      </span>
    );

    if (!canEdit || !field || !userId) {
      return (
        <td className="table__cell whitespace-nowrap text-right">
          {override ? (
            <Hint className="gap-1" hint={<OverrideExplanation field={field} override={override} />}>
              {content}
              <Pencil className="size-3 text-accent" aria-hidden />
              {/* Who changed someone's pay is announced, not left to a hover. */}
              <span className="sr-only"><OverrideExplanation field={field} override={override} /></span>
            </Hint>
          ) : (
            content
          )}
        </td>
      );
    }

    return (
      <td className="table__cell whitespace-nowrap !px-0 !py-0.5 text-right">
        <SalaryCellEditor
          open={openCell === cellKey}
          onOpenChange={next => setOpenCell(next ? cellKey : null)}
          userId={userId}
          day={day.day}
          field={field}
          currentValue={rawValue}
          computedValue={override?.computed ?? rawValue}
          override={override}
          onApplied={next => {
            setOpenCell(null);
            onMonthChange?.(next);
          }}
        >
          {content}
        </SalaryCellEditor>
      </td>
    );
  };

  return (
    <>
    <tr className={cn('table__row', isEmpty && 'text-muted', isToday && '[&>*]:bg-accent-soft')}>
      <th scope="row" className="table__cell whitespace-nowrap text-left font-normal">
        <span className="inline-flex items-center gap-1.5">
          {/* In the date cell, not on the figures it explains: on the payroll
              surface every one of those is an editor. */}
          {expandable ? (
            <Button
              isIconOnly size="sm" variant="ghost"
              className="-ml-1 size-6 min-w-6"
              onPress={() => setExpanded(v => !v)}
              aria-expanded={expanded}
              aria-label={`${expanded ? 'Hide' : 'Show'} the ${pluralise(shifts.length, 'shift')} behind ${formatDayLabelWithWeekday(day.day)}`}
            >
              <ChevronRight className={cn('size-3.5 text-muted transition-transform', expanded && 'rotate-90')} aria-hidden />
            </Button>
          ) : (
            // Keeps the dates aligned down the whole table.
            <span className="-ml-1 inline-block w-6 shrink-0" aria-hidden />
          )}

          {onInspectDay && day.saleCount > 0 ? (
            <Button size="sm" variant="ghost" className="-mx-1 h-6 px-1 text-sm font-normal hover:underline" onPress={() => onInspectDay(day.day)}>
              {formatDayLabelWithWeekday(day.day)}
            </Button>
          ) : (
            <span className={cn(isToday && 'font-medium text-foreground')}>{formatDayLabelWithWeekday(day.day)}</span>
          )}

          {day.missingShift && (
            <Hint hint={MISSING_SHIFT_EXPLANATION} className="shrink-0">
              <AlertTriangle className="size-3.5 text-warning" aria-hidden />
              <span className="sr-only">{MISSING_SHIFT_EXPLANATION}</span>
            </Hint>
          )}

          {day.note && (
            <Hint hint={day.note} className="shrink-0">
              <StickyNote className="size-3.5 text-muted" aria-hidden />
              <span className="sr-only">{day.note}</span>
            </Hint>
          )}

          {/* Facts the day carries, not problems, so greyscale. Leave is what
              explains an empty row: its shift was released on approval. */}
          {hasOvertime && <AttrChip>OT</AttrChip>}
          {day.leave?.map(type => <AttrChip key={type}>{type === 'paid' ? 'Paid leave' : 'Unpaid leave'}</AttrChip>)}
        </span>
      </th>

      {cell('gross', 'grossEarnings', day.grossEarnings === 0 ? '—' : formatUsd(day.grossEarnings), day.grossEarnings, signedMoneyClass(day.grossEarnings))}

      <td className="table__cell whitespace-nowrap text-right tabular-nums">
        {day.netEarnings === 0 ? '—' : formatUsd(day.netEarnings)}
      </td>

      {cell('pct', 'commissionPercent', formatPercent(day.commissionPercent), day.commissionPercent, 'text-muted')}
      {cell('commission', 'commission', day.commission === 0 ? '—' : formatUsd(day.commission), day.commission)}
      {cell('hours', 'hours', formatHours(day.hours), day.hours)}

      {cell(
        'accounts',
        'accountCount',
        day.accountCount === 0 ? '—' : String(day.accountCount),
        day.accountCount,
        day.accountCountSource === 'sales' ? 'text-warning' : undefined,
        // Suppressed on an overridden count, where the figure is an admin's
        // instruction and the union arithmetic below no longer describes it.
        // The orange count needs its reason in words: colour alone says nothing.
        day.accountCountSource === 'sales' && !day.overrides.accountCount
          ? 'No accounts were assigned on the shift, so this counts the creators you made sales on that day.'
          : payingShifts.length > 1 && !day.overrides.accountCount
            ? describeAccountUnion(payingShifts, day.accountCount)
            : undefined,
      )}

      {/* `~` is the whole point of the fix in one character: it says the figure
          is a summary before anyone tries to multiply by it. It is suppressed on
          an overridden rate, where the number is an admin's instruction rather
          than a blend. */}
      {cell(
        'rate',
        'hourlyRate',
        day.hourlyRate === 0 ? '—' : `${isBlendedRate ? '~' : ''}${formatUsd(day.hourlyRate)}`,
        day.hourlyRate,
        'text-muted',
        isBlendedRate
          ? `Blended across ${pluralise(payingShifts.length, 'shift')}. Hourly pay is the sum of each shift at its own rate, not hours times this figure.`
          : undefined,
      )}
      {cell('wage', 'wage', day.wage === 0 ? '—' : formatUsd(day.wage), day.wage)}
      {cell('salary', 'salary', day.salary === 0 ? '—' : formatUsd(day.salary), day.salary, 'font-medium')}
    </tr>

    {expanded &&
      shifts.map((shift, index) => (
        <ShiftRow
          key={`${shift.shiftId}:${shift.occurrenceStart}`}
          shift={shift}
          isFirst={index === 0}
          timezone={timezone}
        />
      ))}
    </>
  );
}

/**
 * Why the day's account count is smaller than the shifts' counts added up.
 *
 * The count is a **union** of the shifts' creators, so a 4-account regular shift
 * and a 3-account overtime shift covering two of the same creators reads `5`,
 * not `7`. Nothing on the row says so, and "5" beside a $3.99 blended rate is
 * what makes a correctly-paid day look miscalculated.
 */
function describeAccountUnion(payingShifts: SalaryShiftBreakdown[], dayCount: number): string {
  const summed = payingShifts.reduce((sum, shift) => sum + shift.accountCount, 0);
  const shared = summed - dayCount;
  const lead = `${pluralise(dayCount, 'distinct account')} across ${pluralise(payingShifts.length, 'shift')}`;

  return shared > 0
    ? `${lead} — ${pluralise(shared, 'account')} worked on more than one shift, counted once. Expand the date for each shift's own count.`
    : `${lead}, none shared. Expand the date for each shift's own count.`;
}

// ─── Shift sub-row ───────────────────────────────────────────────────

/**
 * One shift inside an expanded day, aligned to the day columns it can speak to.
 *
 * The four columns it cannot — gross, net, commission rate, commission — are a
 * single `colSpan`, not four `—`s. Commission is earned on the day's sales and
 * is genuinely not attributable to one shift of it; four em-dashes would read as
 * "this shift earned nothing", which is a different and false claim. The span
 * carries the reason once, on the first sub-row only, where it answers the
 * question rather than repeating it down the block.
 */
function ShiftRow({
  shift,
  isFirst,
  timezone,
}: {
  shift: SalaryShiftBreakdown;
  isFirst: boolean;
  timezone: string;
}) {
  // In-shift cover is stored as its own zero-wage shift precisely so it cannot
  // raise the real shift's account count and therefore its rate (see
  // ca-salary.md §6). Saying so here is the point of showing the row at all —
  // otherwise it looks like accounts that went unpaid by mistake.
  // The other half of the same rule: accounts marked overtime *on* a paying
  // shift. `accountCount` on this row excludes them, so without saying so the
  // row reads as five faces beside the number three — unless every account is
  // marked, which makes this an overtime shift that pays on all of them and
  // has nothing left to explain.
  const split = splitShiftAccounts(shift.creatorIds, shift.overtimeCreatorIds);
  const overtimeIds = split.overtimeIds;

  const kind = shift.paidLeave
    ? 'Paid leave'
    : !shift.paysWage
      ? 'In-shift cover'
      : shift.isOvertime || split.isFullyOvertime
        ? 'Overtime'
        : 'Regular';

  return (
    <tr className="table__row text-muted">
      <th scope="row" className="table__cell pl-14 text-left font-normal">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium text-foreground">{kind}</span>
          <ShiftWindow startMs={shift.occurrenceStart} scheduledHours={shift.scheduledHours} timezone={timezone} />
          <CreatorChipList
            creatorIds={shift.creatorIds}
            overtimeIds={shift.overtimeCreatorIds}
            max={4}
            size="xs"
            emptyLabel={shift.paidLeave ? 'No accounts in the last 7 days' : 'No accounts assigned'}
          />
          {/* Paid leave has no shift of its own: its accounts are borrowed from
              the last day that had some, and the row has to say which day, or
              the count is unverifiable. */}
          {shift.paidLeave && (
            <span className="text-xs">
              {shift.paidLeaveBasisDay
                ? `${shift.payableHours}h on ${formatDayLabelWithWeekday(shift.paidLeaveBasisDay)}’s accounts`
                : 'No recent accounts to rate it on — an admin sets the count'}
            </span>
          )}
          {shift.paysWage && overtimeIds.length > 0 && !split.isFullyOvertime && (
            <span
              className="text-xs text-warning"
              title="Worked inside this shift for the sales only. They add no hours and do not raise the hourly rate."
            >
              {overtimeIds.length} overtime
            </span>
          )}
        </span>
      </th>

      <td colSpan={4} className="table__cell text-right text-xs">
        {isFirst && 'Commission is earned on the day’s sales, not split by shift'}
      </td>

      <td className="table__cell whitespace-nowrap text-right tabular-nums">
        {formatHours(shift.payableHours)}
      </td>
      <td className="table__cell whitespace-nowrap text-right tabular-nums">
        {shift.accountCount === 0 ? '—' : shift.accountCount}
      </td>
      <td className="table__cell whitespace-nowrap text-right tabular-nums">
        {shift.paysWage ? formatUsd(shift.hourlyRate) : '—'}
      </td>
      <td className="table__cell whitespace-nowrap text-right tabular-nums">
        {shift.paysWage ? (
          formatUsd(shift.wage)
        ) : (
          <span title="Cover taken inside a shift already being paid for, so it adds no hours and no wage.">
            No extra pay
          </span>
        )}
      </td>
      <td className="table__cell" />
    </tr>
  );
}

function OverrideExplanation({
  field,
  override,
}: {
  /** Typed optional only because the cell's `field` is; an override implies one. */
  field?: SalaryOverrideField;
  override: NonNullable<SalaryDayResult['overrides'][SalaryOverrideField]>;
}) {
  const computed = field ? formatSalaryField(field, override.computed) : formatUsd(override.computed);
  return (
    <span className="block space-y-1">
      <span className="block">
        Edited by {override.setByName ?? 'an administrator'}
        {override.reason ? ` — ${override.reason}` : ''}
      </span>
      <span className="block text-muted">
        Calculated value: <span className="tabular-nums">{computed}</span>
      </span>
    </span>
  );
}
