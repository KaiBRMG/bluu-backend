'use client';

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  CalendarDays,
  CalendarX2,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Loader2Icon,
  Plus,
  RotateCcw,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { SURFACE } from '@/lib/surfaces';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { useBootPhase } from '@/contexts/BootLoaderContext';
import { useShiftCalendar } from '@/hooks/useShiftCalendar';
import { useCoverageOffers, type CoverageOfferRow } from '@/hooks/useCoverageOffers';
import { useLeaveRequests, type LeaveRequest } from '@/hooks/useLeaveRequests';
import { RequestLeaveDialog, MIN_LEAVE_NOTICE_DAYS, type LeaveTarget } from './RequestLeaveDialog';
import { isWithinRequestWindow } from '@/lib/leave/leaveBalance';
import {
  addDays,
  currentMonthKey,
  dayOfWeek,
  daysInMonth,
  enumerateMonthDays,
  enumerateWeekDays,
  formatDayLabel,
  formatDayLabelWithWeekday,
  formatMonthLabel,
  monthOfDay,
  startOfWeek,
} from '@/lib/salary/salaryDate';
import { formatHours, pluralise } from '@/lib/salary/salaryFormat';
import type { ExpandedShift } from '@/lib/utils/recurrence';
import { matchLeaveToOccurrences, occurrenceKey } from '@/lib/utils/leaveMatch';
import { safeTimezone, toLocalDateStr, todayStr } from '@/lib/utils/timezone';
import { CreatorChip, CreatorChipList } from '@/components/creators/CreatorChip';
import { splitShiftAccounts } from '@/lib/salary/shiftAccounts';

/**
 * The agent's roster at a glance: which days they work, which accounts, and what
 * overtime is going spare.
 *
 * Built as a real calendar grid rather than an agenda list because the question
 * it answers is shaped like a calendar — "am I on next Tuesday", "how many days
 * am I covering Adam". An agenda answers "what's next", which the dashboard's
 * shift list already does.
 *
 * ## Two views, one grid
 *
 * `view="week"` draws a single Monday-first row with its own arrows; `view="month"`
 * draws the full grid. They are the *same* cell renderer over a different list of
 * days, deliberately — the cell is where leave, in-shift cover and the overtime
 * popover all live, and a second implementation of it would be a second place for
 * those to drift.
 *
 * The **dashboard leads with the week** because that is the horizon an agent
 * actually acts on: am I on tomorrow, is there cover going spare this week. A
 * month of ~90px cells answers "am I on the 14th" and buries this week's shift in
 * a thirty-cell scan. The month is one click away in the Full Schedule dialog
 * (`FullScheduleDialog`), which is the same component with `view="month"` and a
 * `MonthPicker` in its header — so nothing an agent can do on the dashboard is
 * missing there, and nothing there needed reimplementing.
 *
 * A week is the one view that can straddle a month boundary, which is why
 * `useShiftCalendar` takes a list of months rather than one.
 *
 * ## One calendar, two layers, and the hierarchy is the design
 *
 * The agent's **own shifts are primary**: filled cell, solid time, full-size
 * avatars, and always first in the cell. Available overtime is **secondary** —
 * no fill, a dashed rule above it, and an orange dot. That ordering is
 * load-bearing: a board that competes with your actual roster is one you misread
 * on a Monday morning. Overtime is an opportunity, not an obligation, and it
 * should look like one.
 *
 * Merging the two also answers the question a separate board could not: *can I
 * actually take this?* An offer on the 14th sitting directly under the shift you
 * already work on the 14th makes "this is inside my shift" or "this is a second
 * shift that day" visible without arithmetic.
 *
 * ## The overtime layer looks one week further than the grid draws
 *
 * Scoping the board to the visible range is right for what it *draws* and wrong
 * for what it *claims*. A week with nothing on it said "No overtime available
 * this week" while accounts sat on the board for the following Tuesday, and
 * nothing on the panel gave the reader a reason to press the arrow — on a
 * first-come board, that is money lost to a scope they were never told about.
 *
 * So the fetch runs to `rangeEnd + 7` and the extra days are summarised in one
 * line under the grid ("2 accounts available next week — the first on Tue 23
 * Sep", with a button that moves the week). They are never drawn: the cells are
 * built from the days in view, so an out-of-range offer has no cell to land in.
 *
 * The lookahead is one week, not the hook's 47-day default, because the line is
 * a nudge to press an arrow rather than a second board — "3 accounts available
 * next week" is actionable, "11 available in the next seven weeks" is not.
 *
 * ## Leave lives on the shift, not in a list
 *
 * Each future shift carries a small `CalendarX2` button. Requesting time off is
 * a thing you do *to a particular shift*, so the control belongs on it — and
 * approving it releases exactly that shift's creator accounts, which are already
 * shown right beside the button. The old "Upcoming Shifts" tab on the
 * time-tracking page existed only to host this and has been removed.
 *
 * ## Times are the agent's own
 *
 * Every time here renders in the viewer's timezone. The roster is managed in
 * SAST and half the team is in the Philippines; making people convert in their
 * heads (or in a browser extension) is the thing this is replacing.
 *
 * The **date** follows the same clock. A shift sits under the day it starts on
 * for the viewer (19:00 SAST on the 24th is 01:00 on the 25th in Manila), and so
 * do overtime offers and "Today". Pay still counts it on the SAST day — that is
 * the salary surfaces' business, not the roster's.
 */

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/**
 * The empty account list, shared.
 *
 * `creatorIds` is optional on `ExpandedShift`, and `?? []` built a fresh array
 * identity on every render — which defeats `CreatorChipList`'s `memo` exactly
 * where it matters most, inside a grid that re-renders on every claim, every
 * leave change and every window focus. The component's own doc warns about this;
 * the adjacent `overtimeIds` prop already avoided it.
 */
const NO_IDS: string[] = [];

/** Declared once so each tooltip and its screen-reader text cannot drift apart. */
const IN_SHIFT_COVER_EXPLANATION =
  'Extra account inside your existing shift. You keep the sales; your hours are unchanged.';

/**
 * The same fact as {@link IN_SHIFT_COVER_EXPLANATION}, for accounts marked
 * overtime **on** a shift the agent is already paid for.
 *
 * Two wordings because the two are genuinely different reads: a cover shift is
 * a whole row that pays nothing, while this is a subset of a row that does pay
 * — and the agent's question there is "why is my rate still on three accounts".
 */
const IN_SHIFT_OVERTIME_EXPLANATION =
  'Worked as overtime inside this shift. You keep the sales, but your hourly rate is still set by your regular accounts only.';

/** A shift that is nothing but overtime. It pays on its own accounts, like any other shift. */
const FULL_OVERTIME_EXPLANATION =
  'An overtime shift — every account on it is overtime, so it pays hourly on all of them, plus the sales.';

interface ShiftCalendarProps {
  /** The month to draw, `YYYY-MM`. Month view only — the week view navigates itself. */
  month?: string;
  timezone: string;
  /** Render available overtime alongside the agent's own shifts. */
  showOvertime?: boolean;
  /** `week` (default) draws one Monday-first row with its own arrows; `month` draws the grid. */
  view?: 'month' | 'week';
  /** Rendered on the header row — the `MonthPicker`, in the Full Schedule dialog. */
  headerAction?: ReactNode;
  /** Renders the Full Schedule button beside the week arrows. Week view only. */
  onOpenFullSchedule?: () => void;
  /** Drop the panel chrome and the `<h2>` — for a dialog that already provides both. */
  bare?: boolean;
  /**
   * Hold the boot screen until this instance's first load finishes (rule 8).
   *
   * Off for the dialog copy: the boot phase is keyed by name, so a second mount
   * sharing the key would clear the first one's phase when it unmounts — and the
   * dialog opens long after boot anyway.
   */
  gateBoot?: boolean;
  className?: string;
}

interface DayCell {
  day: string;
  date: number;
  shifts: ExpandedShift[];
  offers: CoverageOfferRow[];
}

export function ShiftCalendar({
  month: monthProp,
  timezone,
  showOvertime = false,
  view = 'week',
  headerAction,
  onOpenFullSchedule,
  bare = false,
  gateBoot = true,
  className,
}: ShiftCalendarProps) {
  const isWeek = view === 'week';
  const month = monthProp ?? currentMonthKey();

  // Every day key on this panel is the **viewer's** calendar day, matching the
  // times printed beside it — never the salary day.
  const tz = safeTimezone(timezone);
  const today = todayStr(tz);

  // The week the arrows are parked on. Local state, not a prop: the dashboard has
  // no other use for it, and lifting it would make every arrow press re-render
  // the page rather than this panel. `null` follows today, so a timezone that
  // arrives after mount still opens on the right week.
  const [pickedWeek, setWeekStart] = useState<string | null>(null);
  const weekStart = useMemo(() => pickedWeek ?? startOfWeek(today), [pickedWeek, today]);
  const weekEnd = addDays(weekStart, 6);

  // A week can straddle a month boundary; a month never does. Fetching whole
  // months either way is what lets a week of September reuse the entry the last
  // week of September already warmed — see `useShiftCalendar`.
  const months = useMemo(
    () => (isWeek ? [...new Set([monthOfDay(weekStart), monthOfDay(weekEnd)])] : [month]),
    [isWeek, weekStart, weekEnd, month],
  );

  // The days actually drawn, which is what the overtime layer is asked for too.
  // Its default is a rolling window around today — right when the only view was
  // the current month, and wrong the moment the arrows can leave it: a week three
  // arrows out, or a month picked in the Full Schedule dialog, would draw the
  // roster and silently claim no cover was going spare.
  const rangeStart = isWeek ? weekStart : `${month}-01`;
  const rangeEnd = isWeek ? weekEnd : `${month}-${daysInMonth(month)}`;

  // One week further than the grid draws. An offer released for next Tuesday is
  // invisible on a panel scoped to this week, and an agent with no reason to
  // press the arrow never learns it exists — the board is first-come, so that is
  // money lost to a scope nobody told them about. The extra days are fetched,
  // never drawn (the cells are keyed by the days in view), and summarised in one
  // line under the grid. Cheap by construction: the hook's own default window is
  // 47 days wide, so this is a smaller read than the one it replaced.
  const lookaheadEnd = addDays(rangeEnd, 7);

  const { shifts, loading, error, refetch } = useShiftCalendar(months);
  const {
    offers,
    setClaim,
    loading: offersLoading,
    // Both hooks below build a real error message and both used to have it
    // dropped right here. An unreadable list then rendered as an authoritative
    // empty one: "No overtime available this week" for a request that failed,
    // and — worse — no "time off requested" badge on a shift that has one, which
    // also re-offers the leave button for a day already booked off.
    error: offersError,
    refetch: refetchOffers,
  } = useCoverageOffers({
    // Offers are stored by salary day, which can be a day either side of the
    // viewer's. Fetch wide, then bucket by the viewer's day below.
    from: addDays(rangeStart, -1),
    to: addDays(lookaheadEnd, 1),
    status: 'available',
    enabled: showOvertime,
  });

  const {
    leaveRequests,
    requestLeave,
    cancelLeave,
    error: leaveError,
    refetch: refetchLeave,
  } = useLeaveRequests();
  const [leaveTarget, setLeaveTarget] = useState<LeaveTarget | null>(null);

  // ── Refresh ──
  //
  // The panel already revalidates on focus, but that only helps someone who left
  // the window. An agent watching this screen while an admin publishes a roster,
  // or while a claim is being decided, has a two-minute cache and no way to ask.
  // On a first-come board "I can see it is stale and I cannot do anything about
  // it" is the worst of the three states.
  //
  // It refreshes **all three layers**, not just the roster: the grid draws shifts,
  // overtime and leave badges together, and a button that silently refreshed one
  // of them would leave the other two stale behind an affordance that claims
  // otherwise. `refetchOffers` is skipped when the layer is not rendered.
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      // `allSettled`, not `all`: each hook reports its own failure in its own
      // strip, and one rejecting must not abandon the other two — a refresh that
      // left the roster stale because the leave read 500'd is the stale state the
      // button exists to end.
      await Promise.allSettled([
        refetch(),
        refetchLeave(),
        showOvertime ? refetchOffers() : Promise.resolve(),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [refetch, refetchLeave, refetchOffers, showOvertime]);

  // The salary card above this one gates the boot screen, so without this the
  // loader lifted on a finished card sitting over a skeleton calendar.
  // `&& !refreshing`: `refetch` sets the hook's `loading` true, and without this
  // a refresh pressed hours into a session would re-arm a boot phase the boot
  // screen has long finished with.
  useBootPhase('shift-calendar', gateBoot && loading && !refreshing);

  // Not read in the render body — that would make the output depend on when React
  // happened to re-render. But this renderer routinely stays open for weeks
  // (CLAUDE.md rule 9c), and a clock captured once per mount eventually offers
  // "request time off" on shifts that started days ago. Refreshed when the window
  // comes back to the user, which is when they would next act on it.
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const sync = () => {
      if (document.visibilityState === 'visible') setNow(Date.now());
    };
    window.addEventListener('focus', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.removeEventListener('focus', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);

  // Keyed lookup so a cell does not scan the list per shift.
  //
  // Tiered rather than a strict `${shiftId}:${occurrenceStart}` lookup: an admin
  // edit re-homes the occurrence onto a new document id, and the strict key then
  // misses a request that is still pending — the cell would show the shift with
  // no "time off requested" badge while the approvals queue still holds it.
  // `leaveMatch.ts` carries the tiers and the cases it refuses to guess at.
  const leaveByOccurrence = useMemo(
    () => matchLeaveToOccurrences<LeaveRequest, ExpandedShift>(leaveRequests, shifts),
    [leaveRequests, shifts],
  );

  const { cells, weeks } = useMemo(() => {
    const shiftsByDay = new Map<string, ExpandedShift[]>();
    for (const shift of shifts) {
      const key = toLocalDateStr(shift.occurrenceStart, tz);
      const list = shiftsByDay.get(key);
      if (list) list.push(shift);
      else shiftsByDay.set(key, [shift]);
    }
    for (const list of shiftsByDay.values()) list.sort((a, b) => a.occurrenceStart - b.occurrenceStart);

    const offersByDay = new Map<string, CoverageOfferRow[]>();
    if (showOvertime) {
      for (const offer of offers) {
        const key = toLocalDateStr(offer.windowStart, tz);
        const list = offersByDay.get(key);
        if (list) list.push(offer);
        else offersByDay.set(key, [offer]);
      }
      for (const list of offersByDay.values()) list.sort((a, b) => a.windowStart - b.windowStart);
    }

    const dayKeys = isWeek ? enumerateWeekDays(weekStart) : enumerateMonthDays(month);
    const built: DayCell[] = dayKeys.map(key => ({
      day: key,
      date: Number(key.slice(8, 10)),
      shifts: shiftsByDay.get(key) ?? [],
      offers: offersByDay.get(key) ?? [],
    }));

    // A week is already exactly one Monday-first row; only a month needs padding
    // to land its 1st under the right weekday.
    if (isWeek) return { cells: built, weeks: [built] };

    // Monday-first: the roster's week starts on Monday, so Sunday sits last.
    const firstWeekday = dayOfWeek(built[0].day);
    const leadingBlanks = (firstWeekday + 6) % 7;

    // Chunked into real weeks so the grid can declare `role="row"`. A `grid`
    // whose gridcells are not owned by rows is invalid ARIA — assistive tech
    // gets no table structure to traverse — and the flat CSS grid was exactly
    // that. The row wrappers use `display: contents`, so the seven-column
    // layout is unchanged; only the accessibility tree gains a level.
    const padded: Array<DayCell | null> = [...Array.from({ length: leadingBlanks }, () => null), ...built];
    while (padded.length % 7 !== 0) padded.push(null);
    const weeks: Array<Array<DayCell | null>> = [];
    for (let i = 0; i < padded.length; i += 7) weeks.push(padded.slice(i, i + 7));

    return { cells: built, weeks };
  }, [isWeek, weekStart, month, shifts, offers, showOvertime, tz]);

  // One formatter for the whole grid. Constructing an `Intl.DateTimeFormat` is
  // the expensive half (~50-100us); `.format()` is cheap. This was an inline
  // closure rebuilt every render and called two or three times per shift plus
  // twice per offer row, so a month of shifts rebuilt ~60 formatters on every
  // claim, every leave change and every parent re-render.
  const timeFormat = useMemo(
    () => new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit', hour12: true }),
    [tz],
  );
  const formatTime = useCallback((ms: number) => timeFormat.format(new Date(ms)), [timeFormat]);

  // Hoisted out of the cell map: it was an inline async closure rebuilt per
  // shift per render, and both layouts need the identical one.
  const handleCancelLeave = useCallback(
    async (leaveId: string) => {
      try {
        await cancelLeave(leaveId);
        toast.success('Leave request cancelled');
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Could not cancel');
      }
    },
    [cancelLeave],
  );

  // `bare` drops the panel because the Full Schedule dialog is already a surface;
  // nesting one inside the other stacks two overlays and reads as a card in a card.
  const panel = bare ? className : cn('rounded-xl p-4', SURFACE, className);

  /**
   * Every branch below renders through this, so the panel gets one tooltip
   * policy instead of inheriting the sidebar's.
   *
   * `AppLayout`'s provider sets `delayDuration={0}`, which is right for a nav
   * rail where each item is a deliberate target. It is wrong here: the month
   * grid packs up to four triggers into a ~90px cell, so a mouse crossing a week
   * opens a chain of tooltips over the content the agent is reading. 300ms is
   * the value OF Manager's composer already uses for the same reason.
   */
  const withTooltipPolicy = (children: ReactNode) => (
    <TooltipProvider delayDuration={300}>{children}</TooltipProvider>
  );
  // Seven cells on one row have the height a month grid cannot spare, and the week
  // view is the one that has to hold a shift, its accounts and an offer at once.
  const cellMinHeight = isWeek ? 'min-h-[8.5rem]' : 'min-h-[4.75rem]';

  /**
   * The panel header, minus its one variable line.
   *
   * A function rather than JSX inline in the happy path because the loading and
   * error states need it too: dropping the week arrows while a week loads means
   * a second arrow press during the fetch has nothing to hit, and the header
   * reappearing afterwards shifts everything below it.
   */
  const header = (statusLine: ReactNode) => (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div className="min-w-0">
        {!bare && <h2 className="text-sm font-semibold">My schedule</h2>}
        <div className={cn('text-xs text-zinc-400', !bare && 'mt-0.5')}>{statusLine}</div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1">
        {isWeek && (
          <div className="flex items-center gap-1">
            <Button
              size="icon-sm"
              variant="ghost"
              onClick={() => setWeekStart(addDays(weekStart, -7))}
              aria-label={`Previous week, ${formatWeekLabel(addDays(weekStart, -7))}`}
            >
              <ChevronLeft aria-hidden />
            </Button>

            {/* aria-live so a screen reader hears the week change without the
                arrows stealing focus or announcing themselves twice — the same
                shape as `MonthPicker`, because it is the same gesture. */}
            <span className="min-w-[8.5rem] text-center text-sm font-medium tabular-nums" aria-live="polite">
              {formatWeekLabel(weekStart)}
            </span>

            <Button
              size="icon-sm"
              variant="ghost"
              onClick={() => setWeekStart(addDays(weekStart, 7))}
              aria-label={`Next week, ${formatWeekLabel(addDays(weekStart, 7))}`}
            >
              <ChevronRight aria-hidden />
            </Button>

            {/* No forward cap, unlike the salary month picker: a roster is
                published ahead, and next week is the most useful thing on it. */}
            {weekStart !== startOfWeek(today) && (
              <Button
                size="xs"
                variant="ghost"
                onClick={() => setWeekStart(null)}
                className="ml-1 text-zinc-400"
              >
                This week
              </Button>
            )}
          </div>
        )}

        {/* Sits with the arrows rather than beside Full Schedule: it acts on
            what is on screen, and the two things that change it are adjacent.
            Icon-only and `aria-label`-named, deliberately without a tooltip —
            the loading and error branches reuse this header and neither is
            inside `withTooltipPolicy`, so a Tooltip here would be a trigger
            without a provider on exactly the states a stuck reader lands on. */}
        <Button
          size="icon-sm"
          variant="ghost"
          onClick={() => void handleRefresh()}
          disabled={refreshing || loading}
          aria-label={refreshing ? 'Refreshing schedule' : 'Refresh schedule'}
          className="text-zinc-400"
        >
          <RotateCcw className={cn(refreshing && 'activity-spinner animate-spin')} aria-hidden />
        </Button>

        {headerAction}

        {onOpenFullSchedule && (
          <Button size="sm" onClick={onOpenFullSchedule}>
            <CalendarDays aria-hidden />
            Full Schedule
          </Button>
        )}
      </div>
    </div>
  );

  // `!refreshing`: a manual refresh keeps the grid it is refreshing. `shifts` is
  // only replaced on success, so the stale week stays readable and in place
  // rather than collapsing to a skeleton and jumping the scroll back.
  if (loading && !refreshing) {
    return (
      <div className={panel}>
        {header(<Skeleton className="h-3.5 w-40 rounded" />)}
        {/* Shaped to what replaces it, in both layouts.
            The old version drew 35 cells at `h-16` for every month — but a month
            starting on a Saturday or Sunday pads to six rows, so a whole row
            appeared on load, and `h-16` (64px) sits 12px under the real
            `min-h-[4.75rem]`. Across six rows that is ~70px of jump, which drags
            the scroll position with it — the exact failure `SalarySummaryCard`
            documents itself as avoiding. */}
        {isWeek ? (
          <div className="flex flex-col gap-1">
            {Array.from({ length: 7 }).map((_, index) => (
              <Skeleton key={index} className="h-[4.5rem] rounded-md" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: weeks.length * 7 }).map((_, index) => (
              <Skeleton key={index} className="h-[4.75rem] rounded-md" />
            ))}
          </div>
        )}
      </div>
    );
  }

  if (error) {
    return (
      <div className={panel}>
        {header(<span className="text-red-400">{error}</span>)}
        <Button size="sm" variant="outline" onClick={() => void refetch()}>
          <RotateCcw className="size-3.5" aria-hidden />
          Try again
        </Button>
      </div>
    );
  }

  // Counted from the cells, not from the raw lists: the fetch window is padded a
  // day at each end, so those include occurrences from the neighbouring months
  // that this grid never draws.
  const totalShifts = cells.reduce((sum, cell) => sum + cell.shifts.length, 0);
  const totalOffers = cells.reduce((sum, cell) => sum + cell.offers.length, 0);

  // Offers that landed in the fetched lookahead but outside the drawn range —
  // the ones the reader has no way to see from here. Plain array work over a
  // list that is already small; not a hook, because it sits below the early
  // returns and both of those render before any offer has arrived.
  const upcomingDays = showOvertime
    ? offers
        .map(offer => toLocalDateStr(offer.windowStart, tz))
        .filter(day => day > rangeEnd && day <= lookaheadEnd)
        .sort()
    : [];
  const firstUpcomingDay = upcomingDays[0] ?? null;

  const scopeLabel = isWeek ? formatWeekLabel(weekStart) : formatMonthLabel(month);

  return withTooltipPolicy(
    <div className={panel}>
      {header(
        <>
          {totalShifts === 0 ? 'No shifts scheduled' : pluralise(totalShifts, 'shift')} · times in your timezone
        </>,
      )}

      {isWeek ? (
        /* ── The week is seven rows, not seven cells ──

           Every hard constraint the grid imposed traced back to one number: a
           day cell is ~90px. That forced avatars without names, pushed all three
           overtime explanations into tooltips, truncated the start time, and
           drove pay-relevant text to 10px — below this system's own floor for
           content that carries meaning.

           A week has seven days and the full panel width, so a row gives each
           one ~700px instead. Names render, the pay consequence is visible text
           rather than a hover, and the leave button can rest visible because it
           is no longer competing for a cell. The month keeps the grid, in the
           Full Schedule dialog, where it is read for *shape* — "which weeks am I
           heavy" — rather than for detail.

           The two layouts share `ShiftEntry` and `OfferCell`, so what the
           original single-cell renderer was protecting (one definition of leave,
           cover and the claim popover) still holds. What differs between them is
           density, which is the one thing that actually differs. */
        <ul className="flex flex-col gap-1" aria-label={`Shifts for ${scopeLabel}`}>
          {cells.map(cell => {
            const isToday = cell.day === today;
            const hasShift = cell.shifts.length > 0;

            return (
              <li
                key={cell.day}
                className={cn(
                  'flex gap-3 rounded-md border p-2 transition-colors duration-[120ms] sm:gap-4 sm:p-2.5',
                  hasShift || cell.offers.length > 0
                    ? 'border-white/[0.07] bg-white/[0.025]'
                    : 'border-transparent',
                  // `/70` rather than `/40`: at row scale the border is what the
                  // eye lands on for "today", and `/40` measured 1.74:1 against
                  // the canvas — a mark that is technically present and
                  // practically invisible.
                  isToday && 'border-action-blue/70 bg-action-blue/[0.08]',
                )}
              >
                {/* The date column. Fixed width so every row's content starts on
                    the same x — a readable left edge is the point of a list. */}
                <div className="w-14 shrink-0 sm:w-16">
                  <div
                    className={cn(
                      'text-[11px] font-medium uppercase tracking-wide',
                      isToday ? 'text-action-blue' : 'text-zinc-400',
                    )}
                  >
                    {WEEKDAY_LABELS[(dayOfWeek(cell.day) + 6) % 7]}
                  </div>
                  <div
                    className={cn(
                      'text-lg font-semibold tabular-nums leading-tight',
                      isToday ? 'text-action-blue' : 'text-foreground',
                    )}
                  >
                    {cell.date}
                  </div>
                  {/* Today is a shape and a word, never only a hue — the same
                      rule the leave badge follows. */}
                  {isToday && <div className="text-[10px] font-medium text-action-blue">Today</div>}
                </div>

                <div className="min-w-0 flex-1">
                  {!hasShift && cell.offers.length === 0 && (
                    <p className="py-1 text-xs text-zinc-400">No shift</p>
                  )}

                  {cell.shifts.map(shift => (
                    <ShiftEntry
                      key={`${shift.shiftId}-${shift.occurrenceStart}`}
                      shift={shift}
                      day={cell.day}
                      dense={false}
                      leave={leaveByOccurrence.get(occurrenceKey(shift)) ?? null}
                      leaveBlocked={Boolean(leaveError)}
                      now={now}
                      formatTime={formatTime}
                      onRequestLeave={setLeaveTarget}
                      onCancelLeave={handleCancelLeave}
                    />
                  ))}

                  {cell.offers.length > 0 && (
                    <div
                      className={cn(
                        hasShift ? 'mt-2 border-t border-dashed border-white/[0.07] pt-2' : 'mt-0.5',
                      )}
                    >
                      <OfferCell
                        day={cell.day}
                        offers={cell.offers}
                        formatTime={formatTime}
                        now={now}
                        onClaim={setClaim}
                      />
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <div
          className="grid grid-cols-7 gap-1"
          // `role="table"`, not `role="grid"`. The structure was already correct
          // — rows owning cells, `display: contents` keeping the CSS layout — but
          // `grid` tells assistive tech this is an interactive widget and
          // switches some screen readers out of browse mode expecting arrow-key
          // traversal. None was ever implemented, and a promise the widget does
          // not keep is worse than the honest role: this is a table of days whose
          // cells contain their own controls, and DOM order is the navigation.
          role="table"
          aria-label={`Shift calendar for ${scopeLabel}`}
        >
          <div role="row" className="contents">
            {WEEKDAY_LABELS.map(label => (
              <div
                key={label}
                role="columnheader"
                className="pb-1 text-center text-[11px] font-medium text-zinc-400"
              >
                {label}
              </div>
            ))}
          </div>

          {weeks.map((week, weekIndex) => (
            <div key={`week-${weekIndex}`} role="row" className="contents">
              {week.map((cell, dayIndex) => {
                // An empty cell, not an absent one: `aria-hidden` here left the
                // row with fewer cells than the header had columns, which is the
                // one thing a table's structure has to get right.
                if (!cell) return <div key={`blank-${weekIndex}-${dayIndex}`} role="cell" />;
                const isToday = cell.day === today;
                const hasShift = cell.shifts.length > 0;

                return (
                  <div
                    key={cell.day}
                    role="cell"
                    className={cn(
                      cellMinHeight,
                      'rounded-md border p-1.5 transition-colors duration-[120ms]',
                      hasShift ? 'border-white/[0.07] bg-white/[0.03]' : 'border-transparent',
                      isToday && 'border-action-blue/70 bg-action-blue/[0.08]',
                    )}
                  >
                    <span
                      className={cn(
                        'block text-[11px] tabular-nums',
                        isToday ? 'font-semibold text-action-blue' : 'text-zinc-400',
                      )}
                    >
                      {cell.date}
                    </span>

                    {cell.shifts.map(shift => (
                      <ShiftEntry
                        key={`${shift.shiftId}-${shift.occurrenceStart}`}
                        shift={shift}
                        day={cell.day}
                        dense
                        leave={leaveByOccurrence.get(occurrenceKey(shift)) ?? null}
                        leaveBlocked={Boolean(leaveError)}
                        now={now}
                        formatTime={formatTime}
                        onRequestLeave={setLeaveTarget}
                        onCancelLeave={handleCancelLeave}
                      />
                    ))}

                    {/* ── Secondary: overtime going spare ──
                        Always below the day's own shifts and visually quieter, so
                        the roster still reads first. */}
                    {cell.offers.length > 0 && (
                      <div
                        className={cn(
                          hasShift
                            ? 'mt-1.5 border-t border-dashed border-white/[0.07] pt-1'
                            : 'mt-1',
                        )}
                      >
                        <OfferCell
                          day={cell.day}
                          offers={cell.offers}
                          formatTime={formatTime}
                          now={now}
                          onClaim={setClaim}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}

      {/* One quiet line rather than a legend nobody reads. */}
      <p className="mt-3 text-xs text-zinc-400">
        Select the <CalendarX2 className="inline size-3.5 align-[-3px]" aria-hidden /> on a shift to request time off,
        for this month or next. Leave not requested at least {MIN_LEAVE_NOTICE_DAYS} days in advance may be rejected.
      </p>

      {/* An unreadable leave list changes what every cell above means, so it is
          reported once for the grid rather than per shift. */}
      {leaveError && (
        <p className="mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-red-400">
          <CircleAlert className="size-3.5 shrink-0" aria-hidden />
          Couldn&rsquo;t load your time-off requests, so this week may not show them. Requesting time
          off is unavailable until it loads.
        </p>
      )}

      {showOvertime && (
        <p
          className={cn(
            'mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs',
            offersError ? 'text-red-400' : 'text-zinc-400',
          )}
        >
          {offersError ? (
            <>
              <CircleAlert className="size-3.5 shrink-0" aria-hidden />
              {/* Never "no overtime available". The board is first-come, so a
                  failed fetch presented as a confident negative is an agent
                  losing money to a network error they were never told about. */}
              Couldn&rsquo;t check for available overtime.
              <Button
                size="xs"
                variant="ghost"
                className="ml-0.5 text-red-400 hover:text-red-300"
                onClick={() => void refetchOffers()}
              >
                <RotateCcw className="size-3" aria-hidden />
                Try again
              </Button>
            </>
          ) : (
            <>
              <span className="inline-block size-1.5 shrink-0 rounded-full bg-orange-400" aria-hidden />
              {offersLoading && totalOffers === 0
                ? 'Checking for available overtime…'
                : totalOffers === 0
                  ? // The explainer is for a genuinely empty board. When the
                    // line below is about to name accounts a week out, "accounts
                    // appear here when someone's leave is approved" reads as a
                    // contradiction of it — some already have.
                    `No overtime available ${isWeek ? 'this week' : 'this month'}.${
                      firstUpcomingDay === null
                        ? ' Accounts appear here when someone’s leave is approved.'
                        : ''
                    }`
                  : `${pluralise(totalOffers, 'account')} available to cover — select one to claim it.`}
            </>
          )}
        </p>
      )}

      {/* ── Overtime the reader cannot see from here ──

          The line above answers "is there anything going spare *in view*", and
          answering only that was the bug: a week with nothing on it read as a
          flat "No overtime available this week" while accounts sat on the board
          for the Tuesday after, and the panel gave no reason to press the arrow.

          Deliberately a second sentence rather than a clause on the first. The
          two are different claims about different weeks, and a reader who is
          about to claim something this week must not have to parse which half
          of a sentence applies to them. The *same* orange dot, at the same
          strength: it is the same thing one scope away, and a second, dimmer
          orange for one meaning is the drift DESIGN.md §5 names by example.
          Rank is carried by order and by wording, not by a new token.

          Suppressed on an errored fetch — `upcomingDays` comes from the same
          request, so a failure there has already been reported honestly above
          and a confident count here would contradict it. */}
      {showOvertime && !offersError && firstUpcomingDay !== null && (
        <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-zinc-400">
          <span className="inline-block size-1.5 shrink-0 rounded-full bg-orange-400" aria-hidden />
          <span>
            {/* The week view's lookahead *is* exactly next week, so it can count.
                The month view's is only the seven days after the 31st, so a
                count there would read as the whole of next month and be wrong by
                omission — it names the date instead, which is the actionable
                half either way. */}
            {isWeek
              ? `${pluralise(upcomingDays.length, 'account')} available next week`
              : 'More overtime is on the board after this month'}{' '}
            — the first on {formatDayLabelWithWeekday(firstUpcomingDay)}.
          </span>

          {/* Week view only: the month is driven by a prop this panel does not
              own, so there is nowhere for the arrow to go. The sentence still
              carries the date, which is the part that is actionable. */}
          {isWeek && (
            <Button
              size="xs"
              variant="ghost"
              className="ml-0.5 text-orange-400 hover:text-orange-300"
              onClick={() => setWeekStart(addDays(weekStart, 7))}
            >
              View next week
              <ChevronRight className="size-3" aria-hidden />
            </Button>
          )}
        </p>
      )}

      {/* The `!showOvertime` guard used to sit here, which meant this sentence
          never rendered on the dashboard at all — the one surface that always
          passes `showOvertime`. An agent with an empty week got seven blank
          cells and the fact only as 12px meta in the header. An empty roster is
          worth a sentence; the overtime line below says its own separate thing. */}
      {totalShifts === 0 && !loading && !error && (
        <p className="mt-3 text-sm text-zinc-400">
          {isWeek ? 'Nothing scheduled this week.' : 'Nothing scheduled this month.'}
        </p>
      )}

      <RequestLeaveDialog
        target={leaveTarget}
        onClose={() => setLeaveTarget(null)}
        onSubmit={async (leaveType, reason) => {
          if (!leaveTarget) return;
          // No `refetch` afterwards: `requestLeave` already invalidates the cache
          // and reloads, and the reload now reaches every mounted consumer. The
          // extra call here was a second identical round-trip per request.
          await requestLeave(leaveTarget.shiftId, leaveTarget.occurrenceStart, leaveType, reason);
        }}
      />
    </div>,
  );
}

/**
 * `'15 – 21 Sep'`, or `'29 Sep – 5 Oct'` when the week straddles a month.
 *
 * The year is left off: the arrows move a week at a time from today, so the one
 * thing nobody is ever unsure of is which year they are in — and the label has to
 * sit between two arrows in a panel header.
 */
function formatWeekLabel(weekStart: string): string {
  const end = addDays(weekStart, 6);
  return monthOfDay(weekStart) === monthOfDay(end)
    ? `${Number(weekStart.slice(8, 10))} – ${formatDayLabel(end)}`
    : `${formatDayLabel(weekStart)} – ${formatDayLabel(end)}`;
}

// ─── One shift, at either density ────────────────────────────────────

/**
 * A single shift on the roster: its hours, its accounts, what it pays, and any
 * leave attached to it.
 *
 * **One component, two densities.** The week view renders rows with ~700px to
 * spend and the month grid renders cells with ~90px, but leave, in-shift cover
 * and the pay semantics have to mean the same thing in both — a second
 * implementation would be a second place for them to drift, which is what the
 * original single-cell renderer was protecting against. So the layouts differ
 * and this does not: `dense` picks avatars-only and 10–11px type for the grid,
 * or names and readable type for the row.
 *
 * `dense` is the *only* thing it branches on. Anything that would be true in one
 * view and false in the other belongs in the caller, not here.
 */
function ShiftEntry({
  shift,
  day,
  dense,
  leave,
  leaveBlocked,
  now,
  formatTime,
  onRequestLeave,
  onCancelLeave,
}: {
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
  const isOvertime = shift.isOvertime ?? false;
  const paysWage = shift.paysWage ?? true;
  const ids = shift.creatorIds ?? NO_IDS;

  // Accounts on this shift marked overtime. What that means depends on what sits
  // beside them: alongside regular accounts they are worked for the sales only,
  // and on a shift that is nothing else they simply mark the shift as overtime —
  // it pays on them like any other.
  const split = splitShiftAccounts(ids, shift.overtimeCreatorIds);
  const overtimeIds = split.overtimeIds;
  const paidCount = split.paidIds.length;
  const fullOvertime = split.isFullyOvertime;

  // Offered right up until the shift starts. The 4-day notice is guidance, not a
  // gate — an agent who is ill tomorrow still has to tell someone, and refusing
  // the request only moves that conversation somewhere nobody can see it. Not
  // offered on an in-shift cover: there are no hours of its own to take off.
  //
  // Withdrawn entirely while the leave list failed to load: `leave` is null for
  // every shift in that state, so offering the button would invite a second
  // request for a day already booked off. "Unknown" must not render as "none".
  //
  // Only for this salary month and next: each month's allowance is its own, and
  // the server refuses anything further out (`leaveBalance.ts`).
  const canRequestLeave =
    paysWage && !leave && !leaveBlocked && shift.occurrenceStart > now && isWithinRequestWindow(shift.occurrenceStart, now);

  // The cap the salary page tells the agent about, in hours.
  const shiftHours = (shift.occurrenceEnd - shift.occurrenceStart) / 3_600_000;

  const leaveButton = canRequestLeave && (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={() =>
            onRequestLeave({ shiftId: shift.shiftId, occurrenceStart: shift.occurrenceStart })
          }
          aria-label={`Request time off for ${formatDayLabelWithWeekday(day)}`}
          className={cn(
            'relative ml-auto shrink-0 rounded-sm p-1 transition-colors duration-[120ms]',
            'text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-200',
            'focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
            // The glyph stays small; the hit area does not. WCAG 2.5.8 AA wants
            // 24px and neither layout can spare that in ink, so the target is
            // expanded past the icon rather than the icon being inflated.
            'after:absolute after:-inset-1.5 after:content-[""]',
            // Rests visible, at both densities. It used to be `opacity-0` until
            // hover while the line below the calendar instructed the reader to
            // "select the icon on a shift" — an instruction naming a control
            // that was not on screen, and the one thing a first-week agent is
            // explicitly told to look for. `focus-visible` kept it reachable by
            // keyboard and did nothing for the mouse user who could not find it.
            dense ? 'opacity-70 group-hover/shift:opacity-100' : 'opacity-100',
          )}
        >
          <CalendarX2 className={dense ? 'size-3' : 'size-3.5'} aria-hidden />
        </button>
      </TooltipTrigger>
      <TooltipContent>Request time off</TooltipContent>
    </Tooltip>
  );

  return (
    <div className={cn('group/shift', dense ? 'mt-1' : 'mt-0.5 first:mt-0')}>
      {/* An in-shift cover has no hours of its own, so showing a time for it
          would misrepresent what it pays. */}
      {paysWage ? (
        <span
          className={cn(
            'flex items-center gap-1 tabular-nums',
            dense ? 'text-[11px] text-zinc-300' : 'text-sm text-foreground',
          )}
        >
          {(isOvertime || fullOvertime) && (
            <Plus
              className={cn('shrink-0 text-orange-400', dense ? 'size-2.5' : 'size-3.5')}
              aria-hidden
            />
          )}

          {dense ? (
            <>
              {/* Start *and* length. Hours are capped at the shift's scheduled
                  length, so a start time alone left the figure that sets the
                  wage invisible anywhere in the product. Two elements rather
                  than one truncating string: at the 1024px floor the pair
                  overflows a cell, and a single `truncate` clipped the tail —
                  which is the length, the half that decides pay. The length
                  holds its width; the start time gives way first. */}
              <span className="min-w-0 truncate">{formatTime(shift.occurrenceStart)}</span>
              <span className="shrink-0 text-zinc-400">{`· ${formatHours(shiftHours)}`}</span>
              <span className="sr-only">
                {formatTime(shift.occurrenceStart)} – {formatTime(shift.occurrenceEnd)}
              </span>
            </>
          ) : (
            // A row has the width for the full range, so the screen reader and
            // the screen finally say the same thing.
            <>
              <span className="font-medium">
                {formatTime(shift.occurrenceStart)} – {formatTime(shift.occurrenceEnd)}
              </span>
              <span className="text-zinc-400">{`· ${formatHours(shiftHours)}`}</span>
            </>
          )}

          {leaveButton}
        </span>
      ) : dense ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <span
              tabIndex={0}
              className="flex cursor-help items-center gap-0.5 rounded-sm text-[11px] text-orange-400 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <Plus className="size-2.5 shrink-0" aria-hidden />
              Cover
              <span className="sr-only">{IN_SHIFT_COVER_EXPLANATION}</span>
            </span>
          </TooltipTrigger>
          <TooltipContent className="max-w-56 text-center leading-relaxed">
            {IN_SHIFT_COVER_EXPLANATION}
          </TooltipContent>
        </Tooltip>
      ) : (
        // No tooltip and no tab stop in the row layout: there is room to simply
        // say it, and an explanation you can read beats one you have to find.
        <div className="text-sm text-orange-400">
          <span className="flex items-center gap-1 font-medium">
            <Plus className="size-3.5 shrink-0" aria-hidden />
            Cover
          </span>
          <p className="mt-0.5 text-xs text-zinc-400">{IN_SHIFT_COVER_EXPLANATION}</p>
        </div>
      )}

      {/* Avatars carry the accounts in the grid — a ~90px cell is far too narrow
          for names, and the picture is the faster recognition anyway. A row has
          the width, so it names them. Ringed faces are overtime in both, and the
          line below says what the ring means so the colour is never the only
          carrier. */}
      <div className={dense ? 'mt-0.5' : 'mt-1'}>
        <CreatorChipList
          creatorIds={ids}
          // The raw field rather than `split.overtimeIds`: the list only tests
          // membership, and a new array each render would defeat its memo.
          overtimeIds={shift.overtimeCreatorIds}
          max={dense ? 4 : 6}
          size="xs"
          avatarOnly={dense}
          emptyLabel={paysWage ? 'No accounts yet' : undefined}
        />
      </div>

      {paysWage && overtimeIds.length > 0 && !fullOvertime && (
        <span
          className={cn(
            'mt-0.5 flex items-center gap-1 text-orange-400',
            // 11px, not 10px: this is a pay-relevant fact and 10px sits below
            // the smallest step DESIGN.md allows to carry real content.
            dense ? 'text-[11px]' : 'text-xs',
          )}
        >
          <Plus className="size-2.5 shrink-0" aria-hidden />
          {overtimeIds.length} overtime
          {dense ? (
            <span className="sr-only">
              {IN_SHIFT_OVERTIME_EXPLANATION} Paid on {paidCount} account
              {paidCount === 1 ? '' : 's'}.
            </span>
          ) : (
            <span className="text-zinc-400">
              · paid on {paidCount} account{paidCount === 1 ? '' : 's'}
            </span>
          )}
        </span>
      )}

      {/* The row says the pay rule outright. In the grid it stays `sr-only`,
          because a hover card over a ~90px cell covers the week the agent came
          to read — but "visible only on hover" was never a good answer for the
          three explanations that decide what a shift pays. */}
      {!dense && paysWage && overtimeIds.length > 0 && !fullOvertime && (
        <p className="mt-0.5 text-xs text-zinc-400">{IN_SHIFT_OVERTIME_EXPLANATION}</p>
      )}

      {paysWage && fullOvertime && (
        <span
          className={cn(
            'mt-0.5 flex items-center gap-1 text-orange-400',
            dense ? 'text-[11px]' : 'text-xs',
          )}
        >
          Overtime shift
          {dense && <span className="sr-only">{FULL_OVERTIME_EXPLANATION}</span>}
        </span>
      )}

      {!dense && paysWage && fullOvertime && (
        <p className="mt-0.5 text-xs text-zinc-400">{FULL_OVERTIME_EXPLANATION}</p>
      )}

      {leave && <LeaveBadge leave={leave} dense={dense} onCancel={() => onCancelLeave(leave.leaveId)} />}
    </div>
  );
}

// ─── Leave status on a shift ─────────────────────────────────────────

const LEAVE_STATUS_STYLE: Record<LeaveRequest['status'], string> = {
  pending: 'text-orange-400',
  approved: 'text-green-400',
  denied: 'text-red-400',
};

/**
 * What happened to a leave request.
 *
 * A pending request can still be withdrawn, so it carries its own cancel; a
 * resolved one is just a state.
 *
 * The label states the status in words. It used to read `Off?` / `Off` / `Denied`,
 * which made one character of punctuation the difference between "your time off is
 * approved" and "we have not decided" — with the real words reachable only by
 * hovering a non-focusable span. The tooltip now reinforces rather than carries,
 * and the leave *type* and reason are what the announced detail adds.
 *
 * `dense` is the grid's ~90px cell, where the type and reason stay in the
 * tooltip because there is nowhere to put them. The row has the width, so it
 * prints them and the tooltip stops being load-bearing.
 */
function LeaveBadge({
  leave,
  dense,
  onCancel,
}: {
  leave: LeaveRequest;
  dense: boolean;
  onCancel: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);

  const label =
    leave.status === 'pending' ? 'Off — pending' : leave.status === 'approved' ? 'Off' : 'Off — denied';

  const fullState = `${leave.leaveType === 'paid' ? 'Paid' : 'Unpaid'} leave · ${leave.status}${
    leave.reason ? ` — ${leave.reason}` : ''
  }`;

  // The visible label now carries the status, so the announced detail adds only
  // what it does not say rather than repeating it.
  const announcedDetail = `${leave.leaveType === 'paid' ? 'Paid' : 'Unpaid'} leave${
    leave.reason ? ` — ${leave.reason}` : ''
  }`;

  return (
    <span className={cn('flex min-w-0 flex-wrap items-center gap-1', dense ? 'mt-0.5' : 'mt-1')}>
      {dense ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <span
              tabIndex={0}
              className={cn(
                'cursor-help rounded-sm text-[11px] font-medium focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
                LEAVE_STATUS_STYLE[leave.status],
              )}
            >
              {label}
              <span className="sr-only"> · {announcedDetail}</span>
            </span>
          </TooltipTrigger>
          <TooltipContent className="max-w-56 text-center leading-relaxed">{fullState}</TooltipContent>
        </Tooltip>
      ) : (
        // Printed, not hovered, and not a tab stop: the row has room for the
        // whole fact, so there is nothing left for a tooltip to carry.
        <span className={cn('text-xs font-medium', LEAVE_STATUS_STYLE[leave.status])}>
          {label}
          <span className="font-normal text-zinc-400"> · {announcedDetail}</span>
        </span>
      )}

      {leave.status === 'pending' && (
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await onCancel();
                } finally {
                  setBusy(false);
                }
              }}
              aria-label="Withdraw this leave request"
              className={cn(
                // `relative` + an expanded `after` pseudo-element: the glyph is
                // 10–12px but the target must clear WCAG 2.5.8's 24px, and this
                // sits two pixels from the focusable status label beside it, so
                // the spacing exception does not rescue it either.
                'relative shrink-0 rounded-sm p-1 transition-colors duration-[120ms]',
                // `zinc-400`, not `zinc-500`: DESIGN.md §2 records 500 as failing
                // AA on every ground in this app, and this is a control that
                // discards someone's time-off request.
                'text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-200',
                'focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
                'after:absolute after:-inset-1.5 after:content-[""]',
              )}
            >
              {busy ? (
                <Loader2Icon className={cn('activity-spinner', dense ? 'size-2.5' : 'size-3')} aria-hidden />
              ) : (
                <X className={dense ? 'size-2.5' : 'size-3'} aria-hidden />
              )}
            </button>
          </TooltipTrigger>
          <TooltipContent>Withdraw request</TooltipContent>
        </Tooltip>
      )}
    </span>
  );
}

// ─── Overtime in a day cell ──────────────────────────────────────────

/**
 * The day's available cover, and the claim interaction.
 *
 * A popover rather than an inline button, because a month cell is ~90px wide and
 * claiming needs context the cell cannot hold: which creator, whose absence, what
 * hours, and whether anyone else is already in for it. The cell carries the count
 * and the faces; the popover carries the decision.
 */
function OfferCell({
  day,
  offers,
  formatTime,
  now,
  onClaim,
}: {
  day: string;
  offers: CoverageOfferRow[];
  formatTime: (ms: number) => string;
  /**
   * Tells an upcoming window from one that has already happened. Cover that
   * already happened stays claimable until payroll closes on its month
   * (2026-11-17); the server drops it from the board after that, so every
   * offer that reaches this cell can still be claimed.
   */
  now: number;
  onClaim: (offerId: string, claimed: boolean) => Promise<void>;
}) {
  const [busy, setBusy] = useState<string | null>(null);

  const mine = offers.filter(o => o.myClaim).length;
  // Stable identity, so the memoised chip list is not rebuilt on every render of
  // the calendar (a claim landing re-renders every cell).
  const offerCreatorIds = useMemo(() => offers.map(o => o.creatorId), [offers]);

  async function toggle(offer: CoverageOfferRow) {
    setBusy(offer.offerId);
    try {
      const claiming = !offer.myClaim;
      await onClaim(offer.offerId, claiming);
      toast.success(
        claiming ? `You're in for ${offer.creatorName} on ${formatDayLabelWithWeekday(day)}` : 'Claim withdrawn',
      );
    } catch (err) {
      // The server's message says why — already assigned, payroll closed — which
      // is the only useful thing to say here.
      toast.error(err instanceof Error ? err.message : 'Could not update your claim');
    } finally {
      setBusy(null);
    }
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            'flex w-full items-center gap-1 rounded-sm px-0.5 py-px text-left transition-colors duration-[120ms]',
            'hover:bg-white/[0.055] active:bg-white/[0.08]',
            'focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50',
          )}
          aria-label={`${pluralise(offers.length, 'account')} available to cover on ${formatDayLabelWithWeekday(day)}`}
        >
          <span
            className={cn('inline-block size-1.5 shrink-0 rounded-full', mine > 0 ? 'bg-green-400' : 'bg-orange-400')}
            aria-hidden
          />
          <span
            className={cn('shrink-0 text-[11px] font-medium', mine > 0 ? 'text-green-400' : 'text-orange-400')}
          >
            {mine > 0 ? `In for ${mine}` : `+${offers.length}`}
          </span>
          <CreatorChipList creatorIds={offerCreatorIds} max={2} size="xs" avatarOnly />
        </button>
      </PopoverTrigger>

      <PopoverContent align="start" className="w-72 p-0">
        <div className="border-b border-white/[0.07] px-3 py-2">
          <p className="text-sm font-semibold">Overtime available</p>
          <p className="mt-0.5 text-xs text-zinc-400">{formatDayLabelWithWeekday(day)}</p>
        </div>

        <ul className="max-h-72 divide-y divide-white/[0.07] overflow-y-auto">
          {offers.map(offer => {
            const ended = offer.windowEnd <= now;
            return (
              <li key={offer.offerId} className="px-3 py-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <CreatorChip creatorId={offer.creatorId} name={offer.creatorName} />
                    <p className="mt-1 text-xs tabular-nums text-zinc-400">
                      {formatTime(offer.windowStart)} – {formatTime(offer.windowEnd)}
                    </p>
                    {/* Said in words, not only by the button: "Claim" on a day that
                        has passed reads like a bug unless the cell says why. */}
                    {ended && (
                      <p className="mt-0.5 text-xs text-orange-400">
                        {offer.myClaim ? 'Already happened · waiting for an admin' : 'Already happened · still claimable'}
                      </p>
                    )}
                    {offer.originalUserName && (
                      <p className="mt-0.5 text-xs text-zinc-400">Covering {offer.originalUserName}</p>
                    )}
                    {offer.claimCount > 0 && (
                      <p className="mt-0.5 flex items-center gap-1 text-xs text-zinc-400">
                        <Users className="size-3" aria-hidden />
                        <span className="tabular-nums">{offer.claimCount}</span> in so far
                      </p>
                    )}
                  </div>

                  <Button
                    size="xs"
                    variant={offer.myClaim ? 'outline' : 'default'}
                    disabled={busy === offer.offerId}
                    onClick={() => void toggle(offer)}
                    className={cn(
                      'shrink-0',
                      offer.myClaim && 'border-green-500/30 bg-green-500/10 text-green-400 hover:bg-green-500/15',
                    )}
                  >
                    {busy === offer.offerId && <Loader2Icon className="activity-spinner size-3" aria-hidden />}
                    {offer.myClaim ? (
                      <>
                        <Check aria-hidden />
                        In
                      </>
                    ) : (
                      'Claim'
                    )}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>

        <p className="border-t border-white/[0.07] px-3 py-2 text-xs leading-relaxed text-zinc-400">
          Claiming puts your name forward. An admin confirms who covers what — even after the day, until that
          month&apos;s payroll is finalised.
        </p>
      </PopoverContent>
    </Popover>
  );
}
