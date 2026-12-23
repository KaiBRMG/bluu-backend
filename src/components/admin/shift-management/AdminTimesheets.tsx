'use client';

import { useState } from 'react';
import { DateRangeField } from '@/components/filters/DateRangeField';
import { LoadError } from '@/components/states/LoadError';
import TimesheetView from '@/components/timesheet/TimesheetView';
import { useTimesheetData } from '@/hooks/useTimesheetData';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import { addCalendarDays } from '@/lib/utils/timezone';
import { rangeDays } from './analytics/analyticsTypes';

/** The days between the two ends, so 32 calendar days counting both. */
const MAX_SPAN = 31;

/** One person's timesheet over a range of days — the person drawer's Timesheet section. */
export default function AdminTimesheets({ selectedUserId, initialDate }: {
  selectedUserId: string;
  /** Last day of the opening range (YYYY-MM-DD); the range runs 7 days to it. */
  initialDate?: string;
}) {
  const { timezone } = useViewerTimezone();
  const today = new Date().toLocaleDateString('en-CA');
  const [range, setRange] = useState(() => {
    const end = initialDate && initialDate < today ? initialDate : today;
    return { start: addCalendarDays(end, -6), end };
  });

  const rangeError = range.end < range.start
    ? 'The last day must be on or after the first.'
    : rangeDays(range.start, range.end) - 1 > MAX_SPAN
      ? `The longest range is ${MAX_SPAN} days. Start on ${addCalendarDays(range.end, -MAX_SPAN)} or later, or end on ${addCalendarDays(range.start, MAX_SPAN)} or earlier.`
      : null;

  const { entries, sessions, loading, error, refetch } = useTimesheetData(
    selectedUserId,
    rangeError ? null : range.start,
    rangeError ? null : range.end,
    timezone,
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex max-w-sm flex-col gap-1.5">
        <DateRangeField
          hideLabel
          label="Days shown"
          start={range.start}
          end={range.end}
          max={today}
          isInvalid={!!rangeError}
          onChange={(start, end) => setRange({ start, end })}
        />
        {rangeError && <p role="alert" className="text-sm text-danger-soft-foreground">{rangeError}</p>}
      </div>

      {error ? (
        <LoadError message={error} onRetry={refetch} />
      ) : !rangeError && (
        <TimesheetView
          entries={entries}
          sessions={sessions}
          timezone={timezone}
          startDate={range.start}
          endDate={range.end}
          loading={loading}
        />
      )}
    </div>
  );
}
