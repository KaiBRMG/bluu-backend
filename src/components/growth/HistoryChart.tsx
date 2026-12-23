'use client';

import { Area, AreaChart, CartesianGrid, Tooltip, XAxis, YAxis } from 'recharts';
import { AXIS, ChartFrame, ChartTooltip } from '@/components/charts/Chart';
import { formatCompact, formatCount, type SeriesPoint } from '@/lib/growth/metrics';

/**
 * One measured series over time. Imported dynamically: recharts is only paid for
 * once a drawer is open.
 *
 * The axis is scaled to the data, not to zero, or a good month on a large
 * account is a straight line. A failed read is a gap, so the line bridges it.
 */
export function HistoryChart({ name, data, formatDate }: {
  name: string;
  data: SeriesPoint[];
  formatDate: (key: string) => string;
}) {
  return (
    <ChartFrame label={`${name} over time`} className="h-48">
      <AreaChart data={data} margin={{ left: 4, right: 8, top: 8 }}>
        <CartesianGrid vertical={false} />
        <XAxis {...AXIS} dataKey="date" minTickGap={32} tickFormatter={formatDate} />
        <YAxis {...AXIS} width={48} domain={['auto', 'auto']} tickFormatter={formatCompact} />
        <Tooltip content={(props) => <ChartTooltip {...props} formatLabel={formatDate} formatValue={formatCount} />} />
        <Area
          dataKey="value"
          name={name}
          type="monotone"
          connectNulls
          stroke="var(--accent)"
          fill="var(--accent)"
          fillOpacity={0.15}
          strokeWidth={2}
          isAnimationActive={false}
        />
      </AreaChart>
    </ChartFrame>
  );
}
