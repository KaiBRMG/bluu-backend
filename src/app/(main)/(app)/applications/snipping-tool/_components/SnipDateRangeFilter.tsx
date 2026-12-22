'use client';

import { useMemo, useState } from 'react';
import { CalendarIcon, X } from 'lucide-react';
import { Button, Popover, RangeCalendar } from '@heroui/react';
import { parseDate, type CalendarDate } from '@internationalized/date';
import { addCalendarDays, todayStr } from '@/lib/utils/timezone';

/**
 * An inclusive range of calendar days, as `YYYY-MM-DD` in the **viewer's**
 * timezone — the same zone every card on the page renders its date in.
 *
 * Held as day strings rather than instants so the filter means the same thing
 * if the zone is corrected or resolves late: the page turns it into UTC bounds
 * (`getDayBoundsUTC`) at the moment it asks the server.
 */
export interface SnipDayRange {
  from: string;
  to: string;
}

type DayRange = { start: CalendarDate; end: CalendarDate };

/** "3 Nov", or "3 Nov 2025" when the year is not the current one. */
function dayLabel(day: string, thisYear: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: String(y) === thisYear ? undefined : 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

/** The label for a range — shared with the page's filtered-empty line. */
export function snipRangeLabel(range: SnipDayRange, timezone: string): string {
  const thisYear = todayStr(timezone).slice(0, 4);
  return range.from === range.to
    ? dayLabel(range.from, thisYear)
    : `${dayLabel(range.from, thisYear)} – ${dayLabel(range.to, thisYear)}`;
}

interface SnipDateRangeFilterProps {
  value: SnipDayRange | null;
  onChange: (next: SnipDayRange | null) => void;
  timezone: string;
}

/**
 * Filters the library to snips created within a range of days.
 *
 * **The calendar edits a draft; Apply commits it.** Applying on every pick
 * would fetch for a range the user is still choosing. A draft makes the filter
 * one request, and closing the popover any other way discards it, which is
 * what a user who changed their mind expects.
 *
 * A range takes two presses (start, then end); one day is the same day
 * pressed twice. The calendar says so, because the old picker took one press
 * for one day.
 *
 * Presets are in the viewer's timezone, like every date on the page, and apply
 * immediately: they are a complete answer on their own.
 */
export function SnipDateRangeFilter({ value, onChange, timezone }: SnipDateRangeFilterProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DayRange | null>(null);

  const today = todayStr(timezone);
  const presets = useMemo(
    () => [
      { label: 'Today', range: { from: today, to: today } },
      { label: 'Last 7 days', range: { from: addCalendarDays(today, -6), to: today } },
      { label: 'Last 30 days', range: { from: addCalendarDays(today, -29), to: today } },
      { label: 'This month', range: { from: `${today.slice(0, 8)}01`, to: today } },
    ],
    [today],
  );

  const apply = (range: SnipDayRange | null) => {
    onChange(range);
    setOpen(false);
  };

  // Re-seeded from the applied value each time the popover opens, so a
  // discarded edit never leaks into the next visit.
  const openChange = (next: boolean) => {
    if (next) setDraft(value ? { start: parseDate(value.from), end: parseDate(value.to) } : null);
    setOpen(next);
  };

  const max = parseDate(today);

  return (
    <div className="flex items-center gap-1">
      <Popover isOpen={open} onOpenChange={openChange}>
        <Button variant={value ? 'secondary' : 'tertiary'} aria-label={value ? `Date: ${snipRangeLabel(value, timezone)}` : 'Filter by date'}>
          <CalendarIcon className="size-4" aria-hidden />
          {value ? <span className="tabular-nums">{snipRangeLabel(value, timezone)}</span> : 'Date'}
        </Button>
        <Popover.Content placement="bottom start" className="p-0">
          <Popover.Dialog aria-label="Filter by date" className="flex flex-col">
            <div className="flex flex-wrap gap-1 border-b border-separator p-2">
              {presets.map(preset => (
                <Button key={preset.label} variant="ghost" size="sm" onPress={() => apply(preset.range)}>
                  {preset.label}
                </Button>
              ))}
            </div>

            {/* Two months, the current one on the right, so "this month" lands
                beside the recent past. Nothing can have been captured after
                today. */}
            <RangeCalendar
              aria-label="Snips taken between"
              value={draft}
              onChange={setDraft}
              maxValue={max}
              defaultFocusedValue={draft?.start ?? max}
              visibleDuration={{ months: 2 }}
              className="w-auto max-w-none p-3"
            >
              <div className="flex gap-6">
                {[0, 1].map(offset => (
                  <div key={offset} className="w-64">
                    <RangeCalendar.Header>
                      {offset === 0 ? <RangeCalendar.NavButton slot="previous" /> : <div className="size-6" />}
                      <RangeCalendar.Heading className="flex-none" offset={{ months: offset }} />
                      {offset === 1 ? <RangeCalendar.NavButton slot="next" /> : <div className="size-6" />}
                    </RangeCalendar.Header>
                    <RangeCalendar.Grid offset={{ months: offset }} weekdayStyle="narrow">
                      <RangeCalendar.GridHeader>
                        {day => <RangeCalendar.HeaderCell>{day}</RangeCalendar.HeaderCell>}
                      </RangeCalendar.GridHeader>
                      <RangeCalendar.GridBody>
                        {date => <RangeCalendar.Cell date={date} />}
                      </RangeCalendar.GridBody>
                    </RangeCalendar.Grid>
                  </div>
                ))}
              </div>
            </RangeCalendar>

            <div className="flex items-center justify-between gap-2 border-t border-separator p-2">
              <p className="px-1 text-xs text-muted">For one day, press it twice.</p>
              <div className="flex items-center gap-1">
                <Button variant="ghost" size="sm" isDisabled={!value && !draft} onPress={() => apply(null)}>
                  Clear
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  isDisabled={!draft}
                  onPress={() => { if (draft) apply({ from: draft.start.toString(), to: draft.end.toString() }); }}
                >
                  Apply
                </Button>
              </div>
            </div>
          </Popover.Dialog>
        </Popover.Content>
      </Popover>

      {/* A sibling, not a child, of the trigger: a button inside a button is
          invalid, and the clear has to be reachable without opening anything. */}
      {value && (
        <Button isIconOnly variant="ghost" size="sm" aria-label="Clear date filter" onPress={() => onChange(null)}>
          <X className="size-4" />
        </Button>
      )}
    </div>
  );
}
