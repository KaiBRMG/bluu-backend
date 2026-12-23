'use client';

import type { ReactNode } from 'react';
import { ResponsiveContainer, type DefaultLegendContentProps, type TooltipContentProps } from 'recharts';
import { cn } from '@/lib/utils';

/**
 * The parts every recharts chart on a finished page shares: a sized frame that
 * puts axes, grid and cursor on theme tokens, a tooltip card and a legend.
 * Name a series with recharts' own `name`; colour it with `fill` / `stroke`.
 */

/** Spread onto `XAxis` / `YAxis`: no rules or ticks, only labels. */
export const AXIS = { tickLine: false, axisLine: false, tickMargin: 8 } as const;

export function ChartFrame({ label, className, children }: {
  /** What the chart shows, for assistive tech. */
  label: string;
  /** Must set a height. */
  className: string;
  children: ReactNode;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        'w-full min-w-0 text-xs [&_.recharts-cartesian-axis-tick_text]:fill-muted [&_.recharts-cartesian-grid_line]:stroke-separator',
        '[&_.recharts-rectangle.recharts-tooltip-cursor]:fill-default/50 [&_.recharts-curve.recharts-tooltip-cursor]:stroke-border',
        '[&_.recharts-layer]:outline-hidden [&_.recharts-surface]:outline-hidden',
        className,
      )}
    >
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 320, height: 200 }}>
        {children}
      </ResponsiveContainer>
    </div>
  );
}

/** Render as `<Tooltip content={props => <ChartTooltip {...props} … />} />`. */
export function ChartTooltip({ active, payload, label, formatLabel = String, formatValue = String }:
  Partial<TooltipContentProps> & {
    formatLabel?: (label: string) => string;
    formatValue?: (value: number) => string;
  }) {
  if (!active || !payload?.length) return null;

  return (
    <div className="flex min-w-32 flex-col gap-1.5 rounded-xl bg-overlay px-3 py-2 text-xs text-overlay-foreground shadow-overlay">
      <p className="font-medium">{formatLabel(String(label ?? ''))}</p>
      {payload.map(item => (
        <p key={String(item.dataKey)} className="flex items-center gap-2">
          <span aria-hidden className="size-2 shrink-0 rounded-xs" style={{ background: item.color }} />
          <span className="text-muted">{item.name}</span>
          <span className="ml-auto pl-3 font-medium tabular-nums">{formatValue(Number(item.value))}</span>
        </p>
      ))}
    </div>
  );
}

/** Render as `<Legend content={props => <ChartLegend {...props} />} />`. */
export function ChartLegend({ payload }: DefaultLegendContentProps) {
  return (
    <ul className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 pt-3 text-muted">
      {payload?.map(item => (
        <li key={String(item.dataKey)} className="flex items-center gap-1.5">
          <span aria-hidden className="size-2 shrink-0 rounded-xs" style={{ background: item.color }} />
          {item.value}
        </li>
      ))}
    </ul>
  );
}
