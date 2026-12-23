'use client';

import { useCallback, useMemo, useState } from 'react';
import { CalendarDays, CalendarX2, ChevronRight, RefreshCw } from 'lucide-react';
import { Button, Card, Skeleton, toast } from '@heroui/react';
import { WeekNav } from '@/components/filters/WeekNav';
import { LoadError } from '@/components/states/LoadError';
import { useBootPhase } from '@/contexts/BootLoaderContext';
import { useCoverageOffers, type CoverageOfferRow } from '@/hooks/useCoverageOffers';
import { useLeaveRequests, type LeaveRequest } from '@/hooks/useLeaveRequests';
import { useNow } from '@/hooks/useNow';
import { useShiftCalendar } from '@/hooks/useShiftCalendar';
import {
  addDays, currentMonthKey, dayOfWeek, daysInMonth, enumerateMonthDays, enumerateWeekDays,
  formatDayLabel, formatDayLabelWithWeekday, formatMonthLabel, monthOfDay, startOfWeek,
} from '@/lib/salary/salaryDate';
import { pluralise } from '@/lib/salary/salaryFormat';
import { cn } from '@/lib/utils';
import { matchLeaveToOccurrences, occurrenceKey } from '@/lib/utils/leaveMatch';
import type { ExpandedShift } from '@/lib/utils/recurrence';
import { safeTimezone, toLocalDateStr, todayStr } from '@/lib/utils/timezone';
import { OfferPopover } from './OfferPopover';
import { MIN_LEAVE_NOTICE_DAYS, RequestLeaveDialog, type LeaveTarget } from './RequestLeaveDialog';
import { ShiftEntry } from './ShiftEntry';

/**
 * The agent's roster: which days they work, which accounts, and what overtime is
 * going spare.
 *
 * `view="week"` draws seven full-width rows with their own navigation;
 * `view="month"` draws a seven-column grid (the Full Schedule dialog). The week is
 * the horizon an agent acts on; the month is read for shape. Both share
 * `ShiftEntry` and `OfferPopover`, so leave, cover and pay mean the same in each.
 *
 * The agent's **own shifts come first** in a day; overtime sits under a dashed
 * rule. It is an opportunity, not an obligation, and must not be misread as roster.
 *
 * **Overtime is fetched one week past the days drawn** and those extra days are
 * summarised in a line, never drawn. The board is first-come: a flat "nothing this
 * week" while accounts wait for next Tuesday costs somebody money.
 *
 * Leave is requested on the shift itself: approving it releases exactly that
 * shift's accounts.
 *
 * Every time is in the viewer's own timezone, and **so is the date**: a shift sits
 * under the day it starts on for the viewer (19:00 SAST on the 24th is 01:00 on
 * the 25th in Manila), and so do overtime offers and "Today". Pay still counts it
 * on the SAST day, which is the salary surfaces' business, not the roster's.
 */

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

interface DayCell {
  day: string;
  shifts: ExpandedShift[];
  offers: CoverageOfferRow[];
}

export function ShiftCalendar({ month: monthProp, timezone, view, onOpenFullSchedule }: {
  /** The month to draw, `YYYY-MM`. Month view only — the week view navigates itself. */
  month?: string;
  timezone: string;
  /** `week` is the dashboard card; `month` is the body of the Full schedule dialog, which brings its own heading. */
  view: 'month' | 'week';
  /** Renders the Full Schedule button in the header. */
  onOpenFullSchedule?: () => void;
}) {
  const isWeek = view === 'week';
  const month = monthProp ?? currentMonthKey();
  // Every day key here is the **viewer's** calendar day, matching the times beside
  // it, never the salary day.
  const tz = safeTimezone(timezone);
  const today = todayStr(tz);
  // `null` follows today, so a timezone that arrives after mount still opens on
  // the right week.
  const [pickedWeek, setWeekStart] = useState<string | null>(null);
  const weekStart = useMemo(() => pickedWeek ?? startOfWeek(today), [pickedWeek, today]);
  const weekEnd = addDays(weekStart, 6);

  // A week can straddle two months. Whole months are fetched either way, so the
  // weeks of one month share a request.
  const months = useMemo(
    () => (isWeek ? [...new Set([monthOfDay(weekStart), monthOfDay(weekEnd)])] : [month]),
    [isWeek, weekStart, weekEnd, month],
  );
  const rangeStart = isWeek ? weekStart : `${month}-01`;
  const rangeEnd = isWeek ? weekEnd : `${month}-${daysInMonth(month)}`;

  const { shifts, loading, error, refetch } = useShiftCalendar(months);
  const { offers, setClaim, loading: offersLoading, error: offersError, refetch: refetchOffers } = useCoverageOffers({
    // Offers are stored by salary day, which can be a day either side of the
    // viewer's. Fetch wide, then bucket by the viewer's day.
    from: addDays(rangeStart, -1),
    to: addDays(rangeEnd, 8),
    status: 'available',
  });
  const { leaveRequests, requestLeave, cancelLeave, error: leaveError, refetch: refetchLeave } = useLeaveRequests();
  const [leaveTarget, setLeaveTarget] = useState<LeaveTarget | null>(null);
  const now = useNow();

  // All three layers, because the grid draws them together; `allSettled`, because
  // one failed read must not abandon the others.
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    await Promise.allSettled([refetch(), refetchLeave(), refetchOffers()]);
    setRefreshing(false);
  };

  // `!refreshing`: a refresh hours into a session must not re-arm the boot screen.
  // Week only (rule 8): the phase is keyed by name, and the dialog opens long after boot.
  useBootPhase('shift-calendar', isWeek && loading && !refreshing);

  // Tiered, not a strict id lookup: an admin edit re-homes the occurrence onto a
  // new document id, and its pending request must still show.
  const leaveByOccurrence = useMemo(
    () => matchLeaveToOccurrences<LeaveRequest, ExpandedShift>(leaveRequests, shifts),
    [leaveRequests, shifts],
  );

  const cells = useMemo(() => {
    const byDay = new Map<string, DayCell>(
      (isWeek ? enumerateWeekDays(weekStart) : enumerateMonthDays(month)).map(day => [day, { day, shifts: [], offers: [] }]),
    );
    for (const shift of shifts) byDay.get(toLocalDateStr(shift.occurrenceStart, tz))?.shifts.push(shift);
    for (const offer of offers) byDay.get(toLocalDateStr(offer.windowStart, tz))?.offers.push(offer);
    const built = [...byDay.values()];
    for (const cell of built) {
      cell.shifts.sort((a, b) => a.occurrenceStart - b.occurrenceStart);
      cell.offers.sort((a, b) => a.windowStart - b.windowStart);
    }
    return built;
  }, [isWeek, weekStart, month, shifts, offers, tz]);

  const formatTime = useMemo(() => {
    const format = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit', hour12: true });
    return (ms: number) => format.format(ms);
  }, [tz]);

  const withdraw = useCallback(async (leaveId: string) => {
    try {
      await cancelLeave(leaveId);
      toast.success('Leave request cancelled');
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Could not cancel');
    }
  }, [cancelLeave]);

  const totalShifts = cells.reduce((sum, cell) => sum + cell.shifts.length, 0);
  const totalOffers = cells.reduce((sum, cell) => sum + cell.offers.length, 0);
  const firstLoad = loading && !refreshing;
  const scope = isWeek ? `${formatDayLabel(weekStart)} – ${formatDayLabel(weekEnd)}` : formatMonthLabel(month);

  /** A day's own shifts, then what is going spare. */
  const dayBody = (cell: DayCell) => (
    <>
      {cell.shifts.map(shift => (
        <ShiftEntry
          key={`${shift.shiftId}-${shift.occurrenceStart}`}
          shift={shift}
          day={cell.day}
          dense={!isWeek}
          leave={leaveByOccurrence.get(occurrenceKey(shift)) ?? null}
          leaveBlocked={Boolean(leaveError)}
          now={now}
          formatTime={formatTime}
          onRequestLeave={setLeaveTarget}
          onCancelLeave={withdraw}
        />
      ))}
      {cell.offers.length > 0 && (
        <div className={cn(cell.shifts.length > 0 && 'border-t border-dashed border-separator pt-1')}>
          <OfferPopover day={cell.day} offers={cell.offers} dense={!isWeek} formatTime={formatTime} now={now} onClaim={setClaim} />
        </div>
      )}
    </>
  );

  const content = (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          {isWeek && <h2 className="text-base font-medium">My schedule</h2>}
          {firstLoad ? (
            <Skeleton className="mt-1 h-4 w-48 rounded" />
          ) : (
            <p className="text-sm text-muted">
              {error ? 'Not loaded' : totalShifts === 0 ? `Nothing scheduled this ${view}` : pluralise(totalShifts, 'shift')}, times in your timezone
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* No forward cap: a roster is published ahead. */}
          {isWeek && <WeekNav weekStart={weekStart} today={today} onChange={setWeekStart} />}
          <Button
            isIconOnly variant="ghost" className="text-muted"
            aria-label="Refresh schedule"
            isPending={refreshing}
            isDisabled={firstLoad}
            onPress={() => void refresh()}
          >
            <RefreshCw className="size-4" aria-hidden />
          </Button>
          {onOpenFullSchedule && (
            <Button variant="secondary" onPress={onOpenFullSchedule}><CalendarDays className="size-4" aria-hidden /> Full schedule</Button>
          )}
        </div>
      </div>

      {firstLoad ? (
        <div className={isWeek ? 'flex flex-col gap-2' : 'grid grid-cols-7 gap-1.5'} aria-busy="true" aria-label="Loading your schedule">
          {cells.map(cell => <Skeleton key={cell.day} className={isWeek ? 'h-16 rounded-2xl' : 'h-24 rounded-xl'} />)}
        </div>
      ) : error ? (
        <LoadError message={error} onRetry={refetch} />
      ) : isWeek ? (
        <ul className="flex flex-col gap-1" aria-label={`Shifts for ${scope}`}>
          {cells.map(cell => {
            const isToday = cell.day === today;
            const isEmpty = cell.shifts.length === 0 && cell.offers.length === 0;
            return (
              <li key={cell.day} className={cn('flex gap-4 rounded-2xl px-3', isEmpty ? 'py-1.5' : 'py-3', isToday ? 'bg-accent-soft' : !isEmpty && 'bg-surface-secondary')}>
                {/* Fixed width, so every row's content starts on the same edge. */}
                <div className={cn('w-20 shrink-0 text-sm', isEmpty && !isToday && 'text-muted')}>
                  <p className="font-medium tabular-nums">{WEEKDAYS[(dayOfWeek(cell.day) + 6) % 7]} {Number(cell.day.slice(8))}</p>
                  {isToday && <p className="text-xs">Today</p>}
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-3">
                  {isEmpty ? <p className="text-sm text-muted">No shift</p> : dayBody(cell)}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        // `table`, not `grid`: `grid` promises arrow-key traversal. Rows are `display: contents`, so the columns are one CSS grid.
        <div className="grid grid-cols-7 gap-1.5" role="table" aria-label={`Shift calendar for ${scope}`}>
          <div role="row" className="contents">
            {WEEKDAYS.map(label => <div key={label} role="columnheader" className="text-center text-xs font-medium text-muted">{label}</div>)}
          </div>
          {monthRows(cells).map((week, i) => (
            <div key={i} role="row" className="contents">
              {week.map((cell, j) => {
                if (!cell) return <div key={j} role="cell" />;
                const isToday = cell.day === today;
                return (
                  <div
                    key={cell.day}
                    role="cell"
                    className={cn('flex min-h-24 min-w-0 flex-col gap-1.5 rounded-xl p-2', isToday ? 'bg-accent-soft' : cell.shifts.length > 0 && 'bg-surface-secondary')}
                  >
                    <p className={cn('text-xs tabular-nums', isToday ? 'font-semibold' : 'text-muted')}>
                      {Number(cell.day.slice(8))}{isToday && ' · Today'}
                    </p>
                    {dayBody(cell)}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}

      {!firstLoad && !error && (
        <div className="flex flex-col gap-2 text-sm text-muted">
          {!offersError && (
            <OvertimeSummary
              loading={offersLoading}
              inView={totalOffers}
              laterDays={offers
                .map(offer => toLocalDateStr(offer.windowStart, tz))
                .filter(day => day > rangeEnd && day <= addDays(rangeEnd, 7))
                .sort()}
              view={view}
              onNextWeek={isWeek ? () => setWeekStart(addDays(weekStart, 7)) : undefined}
            />
          )}
          <p>
            Select <CalendarX2 className="inline size-4 align-[-3px]" role="img" aria-label="the time-off button" /> on a shift to request time off,
            for this month or next. Leave not requested at least {MIN_LEAVE_NOTICE_DAYS} days in advance may be rejected.
          </p>
          {/* Never "no overtime available": a failed read is not an empty board. */}
          {offersError && <LoadError message="Available overtime could not be checked." onRetry={refetchOffers} />}
          {/* An unreadable leave list changes what every day above means. */}
          {leaveError && (
            <LoadError message="Your time-off requests could not be read, so the schedule may not show them. Requesting time off is unavailable until they load." onRetry={refetchLeave} />
          )}
        </div>
      )}

      <RequestLeaveDialog
        target={leaveTarget}
        onClose={() => setLeaveTarget(null)}
        onSubmit={async (leaveType, reason) => {
          // `requestLeave` already invalidates and reloads for every mounted reader.
          if (leaveTarget) await requestLeave(leaveTarget.shiftId, leaveTarget.occurrenceStart, leaveType, reason);
        }}
      />
    </>
  );

  return isWeek ? <Card className="gap-4">{content}</Card> : <div className="flex flex-col gap-4">{content}</div>;
}

/** Monday-first rows of seven, padded so the 1st lands under its weekday. */
function monthRows(cells: DayCell[]): Array<Array<DayCell | null>> {
  const padded: Array<DayCell | null> = [...Array<null>((dayOfWeek(cells[0].day) + 6) % 7).fill(null), ...cells];
  while (padded.length % 7 !== 0) padded.push(null);
  return Array.from({ length: padded.length / 7 }, (_, i) => padded.slice(i * 7, i * 7 + 7));
}

/**
 * What is going spare in view, then what is waiting just past it. Two sentences,
 * because they are claims about two different weeks.
 */
function OvertimeSummary({ loading, inView, laterDays, view, onNextWeek }: {
  loading: boolean;
  inView: number;
  /** The viewer's day of each offer just past the view, earliest first. */
  laterDays: string[];
  view: 'week' | 'month';
  onNextWeek?: () => void;
}) {
  const firstLater = laterDays[0];
  const dot = <span className="mr-2 inline-block size-1.5 rounded-full bg-warning align-middle" aria-hidden />;
  return (
    <>
      <p>
        {dot}
        {loading && inView === 0 ? 'Checking for available overtime…'
          : inView > 0 ? `${pluralise(inView, 'account')} available to cover. Select one to claim it.`
          : `No overtime available this ${view}.${firstLater ? '' : ' Accounts appear here when someone’s leave is approved.'}`}
      </p>
      {firstLater && (
        <div className="flex flex-wrap items-center gap-x-2">
          {/* The month's lookahead is only seven days, so a count there would read as all of next month. */}
          <p>
            {dot}
            {view === 'week' ? `${pluralise(laterDays.length, 'account')} available next week` : 'More overtime is on the board after this month'}, the
            first on {formatDayLabelWithWeekday(firstLater)}.
          </p>
          {onNextWeek && <Button size="sm" variant="ghost" onPress={onNextWeek}>View next week <ChevronRight className="size-3.5" aria-hidden /></Button>}
        </div>
      )}
    </>
  );
}
