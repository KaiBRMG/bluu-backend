'use client';

import { useState, useMemo } from 'react';
import { useTimesheetData } from '@/hooks/useTimesheetData';
import { useUserData } from '@/hooks/useUserData';
import TimesheetView from './TimesheetView';
import { Card } from '@heroui/react';
import { DayPicker } from './DayPicker';
import { LoadError } from './LoadError';

function toDateString(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + days);
  return toDateString(date);
}

export default function UserTimesheet() {
  const { userData } = useUserData();
  const userTimezone = userData?.timezone || 'UTC';

  const yesterday = useMemo(() => addDays(toDateString(new Date()), -1), []);
  const [selectedDate, setSelectedDate] = useState(yesterday);

  // Selected date is the END date (shown at top); show 7 days ending on that date.
  // Today is never included — timesheets are only available from yesterday back.
  const { startDate, endDate } = useMemo(() => ({
    startDate: addDays(selectedDate, -6),
    endDate: selectedDate,
  }), [selectedDate]);

  const { entries, timezone, loading, error, refetch } = useTimesheetData(null, startDate, endDate, userTimezone);

  return (
    <Card>
      <Card.Content className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">
            The seven days up to the date you pick. Today is on the Today&apos;s sessions tab.
          </p>
          <DayPicker label="Week ending" value={selectedDate} max={yesterday} onChange={setSelectedDate} />
        </div>

        {/* An error is not an empty week: the rows of dashes are not drawn. */}
        {error && !loading ? (
          <LoadError message={error} onRetry={refetch} />
        ) : (
          <TimesheetView
            entries={entries}
            timezone={timezone}
            startDate={startDate}
            endDate={endDate}
            loading={loading}
          />
        )}
      </Card.Content>
    </Card>
  );
}
