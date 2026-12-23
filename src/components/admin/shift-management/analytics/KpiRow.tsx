'use client';

import { Card } from '@heroui/react';
import type { AnalyticsData } from '@/hooks/useAnalyticsData';
import { formatDuration, formatPercent } from './analyticsTypes';

/** A headline number's job is to be read; a chart around it would only add ink. */
function StatTile({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <Card className="gap-1">
      <span className="text-sm text-muted">{label}</span>
      <span className="text-2xl font-semibold tabular-nums">{value}</span>
      <span className="text-xs text-muted">{hint}</span>
    </Card>
  );
}

export function KpiRow({ data }: { data: AnalyticsData }) {
  const { totals, adherence, focus } = data;

  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(10rem,1fr))] gap-3">
      <StatTile
        label="Total worked"
        value={formatDuration(totals.workingSeconds + totals.breakSeconds)}
        hint={`${formatDuration(totals.workingSeconds)} working + ${formatDuration(totals.breakSeconds)} break`}
      />
      <StatTile
        label="Average per day worked"
        value={totals.avgDayWorkingSeconds !== null ? formatDuration(totals.avgDayWorkingSeconds) : '—'}
        hint={`${totals.daysWorked} day${totals.daysWorked === 1 ? '' : 's'} with activity`}
      />
      <StatTile
        label="Activity"
        value={totals.activityMean !== null ? `${Math.round(totals.activityMean)}%` : '—'}
        hint={`${totals.screenshotCount} capture${totals.screenshotCount === 1 ? '' : 's'} · input, not output`}
      />
      <StatTile
        label="Punctuality"
        value={formatPercent(adherence.punctuality)}
        hint={`${adherence.late} late · ${adherence.absent} absent`}
      />
      <StatTile
        label="Focus time"
        value={formatDuration(focus.focusSecondsInBlocks)}
        hint={`${focus.focusBlockCount} block${focus.focusBlockCount === 1 ? '' : 's'} of 25 minutes or more`}
      />
      <StatTile
        label="Active people"
        value={String(totals.activeUserCount)}
        hint={`of ${data.rosterSize} on the roster`}
      />
    </div>
  );
}
