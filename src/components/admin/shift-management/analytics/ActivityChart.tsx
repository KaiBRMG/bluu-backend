'use client';

import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from 'recharts';
import { AXIS, ChartFrame, ChartTooltip } from '@/components/charts/Chart';
import type { DailyPoint, AnalyticsTotals } from '@/lib/utils/analyticsAggregate';
import { SEQUENTIAL_HUE } from './analyticsTypes';
import { ChartCard } from './ChartCard';
import { DailyChart } from './DailyChart';

const ACTIVITY_CAVEAT =
  'Activity measures keyboard/mouse input, not output — reading, calls and thinking register as inactive. ' +
  'It is also produced by two different methods per capture, so treat cross-person comparisons with care.';

/**
 * Two single-axis charts, deliberately NOT one dual-axis chart: a count of
 * captures and a percentage share no scale, and overlaying them on two y-axes
 * would invite false correlation.
 */
export function ActivityChart({ totals, series }: { totals: AnalyticsTotals; series: DailyPoint[] }) {
  const histogram = (totals.activityHistogram ?? []).map((count, i) => ({
    bucket: `${i * 10}–${i * 10 + 9}%`,
    count,
  }));
  const trend = series
    .filter(p => p.activityMean !== null)
    .map(p => ({ date: p.date, value: Math.round(p.activityMean!) }));

  return (
    <>
      <ChartCard
        title="Activity distribution"
        description="How many screenshot windows fell in each activity band."
        caveat={ACTIVITY_CAVEAT}
        empty={!histogram.some(h => h.count > 0)}
        emptyMessage="No activity samples in this range."
      >
        <ChartFrame label="Captures per activity band" className="h-56">
          <BarChart data={histogram} margin={{ left: 4, right: 8, top: 8 }}>
            <CartesianGrid vertical={false} />
            <XAxis {...AXIS} dataKey="bucket" minTickGap={4} />
            <YAxis {...AXIS} width={32} allowDecimals={false} />
            <Tooltip content={props => <ChartTooltip {...props} />} />
            <Bar isAnimationActive={false} dataKey="count" name="Captures" fill={SEQUENTIAL_HUE} radius={[4, 4, 0, 0]} />
          </BarChart>
        </ChartFrame>
      </ChartCard>

      <ChartCard
        title="Activity over time"
        description="Mean activity per day, weighted by capture count."
        empty={trend.length === 0}
        emptyMessage="No activity samples in this range."
      >
        <DailyChart
          kind="line"
          data={trend}
          name="Mean activity"
          color={SEQUENTIAL_HUE}
          domain={[0, 100]}
          formatTick={v => `${v}%`}
          formatValue={v => `${v}%`}
        />
      </ChartCard>
    </>
  );
}
