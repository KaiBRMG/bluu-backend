'use client';

import { Bar, BarChart, CartesianGrid, Legend, Tooltip, XAxis, YAxis } from 'recharts';
import { AXIS, ChartFrame, ChartLegend, ChartTooltip } from '@/components/charts/Chart';
import type { AdherenceSummary } from '@/lib/utils/analyticsAggregate';
import {
  STATUS_ON_TIME, STATUS_LATE, STATUS_ABSENT,
  formatDateShort, formatDuration, formatPercent,
} from './analyticsTypes';
import { ChartCard } from './ChartCard';

// Status colours, never reused as series colours. They always ship with a
// legend and a label — status must never be carried by colour alone.
export function AdherenceCard({ adherence }: { adherence: AdherenceSummary }) {
  return (
    <ChartCard
      title="Schedule adherence"
      description={
        `${adherence.onTime} on time · ${adherence.late} late · ${adherence.absent} absent ` +
        `— ${formatPercent(adherence.punctuality)} punctual. ` +
        `${formatDuration(adherence.unrosteredOvertimeSeconds)} worked outside rostered shifts.`
      }
      empty={adherence.onTime + adherence.late + adherence.absent === 0}
      emptyMessage="No shifts rostered in this range."
    >
      <ChartFrame label="Shifts per day by attendance" className="h-60">
        <BarChart data={adherence.byDate} margin={{ left: 4, right: 8, top: 8 }}>
          <CartesianGrid vertical={false} />
          <XAxis {...AXIS} dataKey="date" minTickGap={24} tickFormatter={formatDateShort} />
          <YAxis {...AXIS} width={32} allowDecimals={false} />
          <Tooltip content={props => <ChartTooltip {...props} formatLabel={formatDateShort} />} />
          <Legend content={props => <ChartLegend {...props} />} />
          <Bar isAnimationActive={false} dataKey="onTime" name="On time" stackId="a" fill={STATUS_ON_TIME} />
          <Bar isAnimationActive={false} dataKey="late" name="Late" stackId="a" fill={STATUS_LATE} />
          <Bar isAnimationActive={false} dataKey="absent" name="Absent" stackId="a" fill={STATUS_ABSENT} radius={[4, 4, 0, 0]} />
        </BarChart>
      </ChartFrame>
    </ChartCard>
  );
}
