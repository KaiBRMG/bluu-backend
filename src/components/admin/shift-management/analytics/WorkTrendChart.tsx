'use client';

import { Area, AreaChart, CartesianGrid, Legend, Tooltip, XAxis, YAxis } from 'recharts';
import { AXIS, ChartFrame, ChartLegend, ChartTooltip } from '@/components/charts/Chart';
import type { DailyPoint } from '@/lib/utils/analyticsAggregate';
import {
  SERIES_WORKING, SERIES_BREAK, SERIES_IDLE, SERIES_PAUSE,
  formatDateShort, formatDuration, toHours,
} from './analyticsTypes';
import { ChartCard } from './ChartCard';

const SERIES = [
  { key: 'working', name: 'Working', color: SERIES_WORKING },
  { key: 'break', name: 'Break', color: SERIES_BREAK },
  { key: 'idle', name: 'Idle', color: SERIES_IDLE },
  // "Paused / asleep": the tracker injects a synthetic pause to exclude a span
  // the machine was suspended, so this band is not purely user-initiated.
  { key: 'pause', name: 'Paused / asleep', color: SERIES_PAUSE },
];

export function WorkTrendChart({ series }: { series: DailyPoint[] }) {
  const data = series.map(p => ({
    date: p.date,
    working: toHours(p.workingSeconds),
    break:   toHours(p.breakSeconds),
    idle:    toHours(p.idleSeconds),
    pause:   toHours(p.pauseSeconds),
  }));

  return (
    <ChartCard
      title="Time breakdown"
      description="Hours per day by tracked state. Total worked = working + break."
      empty={data.length === 0}
      className="col-span-full"
    >
      <ChartFrame label="Hours per day by tracked state" className="h-70">
        <AreaChart data={data} margin={{ left: 4, right: 8, top: 8 }}>
          <CartesianGrid vertical={false} />
          <XAxis {...AXIS} dataKey="date" minTickGap={24} tickFormatter={formatDateShort} />
          <YAxis {...AXIS} width={38} tickFormatter={v => `${v}h`} />
          <Tooltip
            content={props => (
              <ChartTooltip {...props} formatLabel={formatDateShort} formatValue={v => formatDuration(v * 3600)} />
            )}
          />
          <Legend content={props => <ChartLegend {...props} />} />
          {SERIES.map(s => (
            <Area
              isAnimationActive={false}
              key={s.key}
              dataKey={s.key}
              name={s.name}
              type="monotone"
              stackId="1"
              stroke={s.color}
              fill={s.color}
              fillOpacity={0.5}
              strokeWidth={2}
            />
          ))}
        </AreaChart>
      </ChartFrame>
    </ChartCard>
  );
}
