'use client';

import { Label, Meter } from '@heroui/react';
import type { WellbeingSummary } from '@/lib/utils/analyticsAggregate';
import type { AnalyticsUserRow } from '@/hooks/useAnalyticsData';
import { SERIES_BREAK, formatDuration, formatPercent, toHours } from './analyticsTypes';
import { ChartCard } from './ChartCard';
import { DailyChart } from './DailyChart';

/** The five people a signal is most about, highest first; people at zero are left out. */
function Leaders({ title, byUser, field, unit = '' }: {
  title: string;
  byUser: AnalyticsUserRow[];
  field: 'maxConsecutiveDays' | 'noBreakDays';
  unit?: string;
}) {
  const top = byUser.filter(u => u[field] > 0).sort((a, b) => b[field] - a[field]).slice(0, 5);
  if (top.length === 0) return null;

  return (
    <div>
      <h4 className="mb-2 text-xs text-muted">{title}</h4>
      <ul className="flex flex-col gap-1 text-sm">
        {top.map(u => (
          <li key={u.userId} className="flex justify-between gap-2">
            <span className="truncate">{u.displayName}</span>
            <span className="shrink-0 tabular-nums">{u[field]}{unit}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Break utilisation and streaks. Framed as a wellbeing signal, not a ranking —
 * chronic under-breaking and long unbroken streaks are the things worth seeing.
 */
export function WellbeingCard({ wellbeing, byUser }: { wellbeing: WellbeingSummary; byUser: AnalyticsUserRow[] }) {
  const data = wellbeing.byDate.map(d => ({ date: d.date, value: toHours(d.breakSeconds) }));
  const breakSeconds = wellbeing.byDate.reduce((sum, d) => sum + d.breakSeconds, 0);

  return (
    <ChartCard
      title="Breaks & wellbeing"
      description={
        `${formatPercent(wellbeing.breakUtilisation)} of the earned break allowance was used. ` +
        `${wellbeing.noBreakDays} day${wellbeing.noBreakDays === 1 ? '' : 's'} of 4h+ with no break at all.`
      }
    >
      <div className="flex flex-col gap-4">
        <Meter
          value={Math.min(100, Math.round((wellbeing.breakUtilisation ?? 0) * 100))}
          valueLabel={`${formatDuration(breakSeconds)} of ${formatDuration(wellbeing.breakAllowanceSeconds)}`}
        >
          <Label>Break allowance used</Label>
          <Meter.Output />
          <Meter.Track>
            <Meter.Fill />
          </Meter.Track>
        </Meter>

        {data.some(d => d.value > 0) ? (
          <DailyChart
            kind="bar"
            data={data}
            name="Break taken"
            color={SERIES_BREAK}
            formatTick={v => `${v}h`}
            formatValue={v => formatDuration(v * 3600)}
            className="h-44"
          />
        ) : (
          <p className="py-8 text-center text-sm text-muted">No breaks taken in this range.</p>
        )}

        <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4">
          <Leaders title="Longest streak (consecutive days worked)" byUser={byUser} field="maxConsecutiveDays" unit="d" />
          <Leaders title="Most days without a break" byUser={byUser} field="noBreakDays" />
        </div>
      </div>
    </ChartCard>
  );
}
