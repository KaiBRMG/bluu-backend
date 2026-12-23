'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@heroui/react';
import { addMonths, currentMonthKey, formatMonthLabel } from '@/lib/salary/salaryDate';
import { cn } from '@/lib/utils';

/**
 * Step through salary months. Two arrows and a label, not a date picker: months
 * are read in order and the one anyone wants is almost always this one or last
 * one. Both arrows stop where the data stops: back at `earliest`, forward at the
 * current month. `latest` raises that ceiling for the Full Schedule dialog, since
 * a roster is published ahead; money never is.
 */
export function MonthPicker({ month, onChange, earliest, latest, className }: {
  month: string;
  onChange: (month: string) => void;
  /** Oldest selectable month, `YYYY-MM`. Defaults to two years back. */
  earliest?: string;
  /** Newest selectable month, `YYYY-MM`. Defaults to the current month. */
  latest?: string;
  className?: string;
}) {
  const current = currentMonthKey();
  const previous = addMonths(month, -1);
  const next = addMonths(month, 1);

  return (
    <div className={cn('flex items-center gap-1', className)}>
      <Button
        isIconOnly size="sm" variant="ghost"
        isDisabled={previous < (earliest ?? addMonths(current, -24))}
        onPress={() => onChange(previous)}
        aria-label={`Previous month, ${formatMonthLabel(previous)}`}
      >
        <ChevronLeft className="size-4" aria-hidden />
      </Button>
      <span className="min-w-36 text-center text-sm font-medium tabular-nums" aria-live="polite">{formatMonthLabel(month)}</span>
      <Button
        isIconOnly size="sm" variant="ghost"
        isDisabled={next > (latest ?? current)}
        onPress={() => onChange(next)}
        aria-label={`Next month, ${formatMonthLabel(next)}`}
      >
        <ChevronRight className="size-4" aria-hidden />
      </Button>
      {month !== current && <Button size="sm" variant="tertiary" onPress={() => onChange(current)}>This month</Button>}
    </div>
  );
}
