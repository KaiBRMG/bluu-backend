'use client';

import {
  Bar, BarChart, CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis,
} from 'recharts';
import { AXIS, ChartFrame, ChartTooltip } from '@/components/charts/Chart';
import { formatDateShort } from './analyticsTypes';

/** One measure per day, as bars (an amount) or a line (a rate). One axis, one series. */
export function DailyChart({ kind, data, name, color, formatTick, formatValue, domain, className = 'h-56' }: {
  kind: 'bar' | 'line';
  data: Array<{ date: string; value: number }>;
  name: string;
  color: string;
  formatTick?: (value: number) => string;
  formatValue: (value: number) => string;
  domain?: [number, number];
  className?: string;
}) {
  const Chart = kind === 'bar' ? BarChart : LineChart;

  return (
    <ChartFrame label={`${name} per day`} className={className}>
      <Chart data={data} margin={{ left: 4, right: 8, top: 8 }}>
        <CartesianGrid vertical={false} />
        <XAxis {...AXIS} dataKey="date" minTickGap={24} tickFormatter={formatDateShort} />
        <YAxis {...AXIS} width={38} domain={domain} tickFormatter={formatTick} />
        <Tooltip content={props => <ChartTooltip {...props} formatLabel={formatDateShort} formatValue={formatValue} />} />
        {kind === 'bar'
          ? <Bar isAnimationActive={false} dataKey="value" name={name} fill={color} radius={[4, 4, 0, 0]} />
          : <Line isAnimationActive={false} dataKey="value" name={name} type="monotone" stroke={color} strokeWidth={2} dot={false} activeDot={{ r: 4 }} />}
      </Chart>
    </ChartFrame>
  );
}
