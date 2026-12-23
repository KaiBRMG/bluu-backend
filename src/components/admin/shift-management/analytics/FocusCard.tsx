'use client';

import type { FocusSummary } from '@/lib/utils/analyticsAggregate';
import { SERIES_WORKING, SERIES_IDLE, formatDuration, formatPercent, toHours } from './analyticsTypes';
import { ChartCard } from './ChartCard';
import { DailyChart } from './DailyChart';

/**
 * Focus time and fragmentation as two single-axis charts: hours and a per-hour
 * rate share no scale, so one chart with two y-axes would let any pair of lines
 * be made to look correlated.
 */
export function FocusCard({ focus }: { focus: FocusSummary }) {
  const focusData = focus.byDate.map(d => ({ date: d.date, value: toHours(d.focusSecondsInBlocks) }));
  const fragData = focus.byDate
    .filter(d => d.fragmentationRatio !== null)
    .map(d => ({ date: d.date, value: Math.round((d.fragmentationRatio ?? 0) * 10) / 10 }));

  return (
    <>
      <ChartCard
        title="Focus time"
        description={
          `Uninterrupted working blocks of 25 minutes or more. ` +
          `Longest ${formatDuration(focus.longestFocusBlockSeconds)} · ` +
          `${formatPercent(focus.focusRatio)} of working time is in focus blocks.`
        }
        empty={!focusData.some(d => d.value > 0)}
        emptyMessage="No focus blocks in this range."
      >
        <DailyChart
          kind="bar"
          data={focusData}
          name="Focus time"
          color={SERIES_WORKING}
          formatTick={v => `${v}h`}
          formatValue={v => formatDuration(v * 3600)}
        />
      </ChartCard>

      <ChartCard
        title="Fragmentation"
        description={
          `Interruptions (idle, break or pause) per working hour. ` +
          `Overall ${focus.fragmentationRatio !== null ? focus.fragmentationRatio.toFixed(1) : '—'} per hour ` +
          `across ${focus.interruptionCount} interruption${focus.interruptionCount === 1 ? '' : 's'}.`
        }
        caveat="Machine-sleep gaps are excluded — a laptop suspending is not an interruption."
        empty={fragData.length === 0}
        emptyMessage="No working time in this range."
      >
        <DailyChart
          kind="line"
          data={fragData}
          name="Interruptions"
          color={SERIES_IDLE}
          formatValue={v => `${v} / hour`}
        />
      </ChartCard>
    </>
  );
}
