'use client';

import { format, subMonths } from 'date-fns';
import { DateRangeField } from '@/components/filters/DateRangeField';
import { OptionSelect } from '@/components/smm/shared/OptionSelect';

/**
 * The period control of the analytics and sales pages: a list of presets, then
 * the days they cover, always on screen. Changing the days switches to a custom
 * range seeded from what was showing.
 */

/** "October" for 0, "September" for 1 — the month labels the presets carry. */
export function monthName(monthsBack: number, now = new Date()): string {
  return format(subMonths(now, monthsBack), 'MMMM');
}

/** `YYYY-MM-DD` → a local Date at noon, so no timezone shifts it a day. */
export function dayKeyToDate(day: string | null | undefined): Date | undefined {
  return day ? new Date(`${day}T12:00:00`) : undefined;
}

export function PeriodPicker<P extends string>({
  options,
  value,
  onPresetChange,
  from,
  to,
  onRangeChange,
}: {
  options: Array<{ value: P; label: string }>;
  /** The selected preset, or `custom` for a hand-picked range. */
  value: P | 'custom';
  onPresetChange: (preset: P) => void;
  /** The days on display (`YYYY-MM-DD`) — the preset's own while one is selected. */
  from: string | null | undefined;
  to: string | null | undefined;
  onRangeChange: (from: string, to: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <OptionSelect
        aria-label="Period"
        variant="primary"
        className="w-44"
        value={value}
        options={value === 'custom' ? [{ value: 'custom', label: 'Custom dates' }, ...options] : options}
        onChange={next => { if (next !== 'custom') onPresetChange(next as P); }}
      />
      <DateRangeField label="Dates" hideLabel start={from ?? ''} end={to ?? ''} onChange={onRangeChange} />
    </div>
  );
}
