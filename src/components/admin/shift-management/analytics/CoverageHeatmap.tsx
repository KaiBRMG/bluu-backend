'use client';

import { SEQUENTIAL_HUE, WEEKDAY_LABELS, formatDuration } from './analyticsTypes';
import { ChartCard } from './ChartCard';

const hourLabel = (h: number) => `${String(h).padStart(2, '0')}:00`;

/**
 * Weekday × local-hour coverage, as a CSS grid: recharts has no heatmap.
 * Sequential encoding: one hue, opacity-ramped from the surface.
 */
export function CoverageHeatmap({ heatmap }: { heatmap: number[][] }) {
  const max = Math.max(0, ...heatmap.flat());

  return (
    <ChartCard
      title="Coverage"
      description="Working hours by weekday and local hour — when people are actually online."
      empty={max === 0}
      emptyMessage="No coverage data in this range."
      className="col-span-full"
    >
      <div className="overflow-x-auto">
        <div className="min-w-160 text-xs text-muted">
          <div aria-hidden className="mb-1 flex gap-0.5 pl-10">
            {Array.from({ length: 24 }, (_, h) => (
              <span key={h} className="flex-1 text-center tabular-nums">{h % 3 === 0 ? h : ''}</span>
            ))}
          </div>

          {heatmap.map((row, wd) => {
            const busiest = row.indexOf(Math.max(...row));
            return (
              <div
                key={wd}
                role="img"
                aria-label={row[busiest] > 0
                  ? `${WEEKDAY_LABELS[wd]}: ${formatDuration(row.reduce((a, b) => a + b, 0))} worked, busiest at ${hourLabel(busiest)}`
                  : `${WEEKDAY_LABELS[wd]}: nobody worked`}
                className="mb-0.5 flex items-center gap-0.5"
              >
                <span className="w-10 shrink-0 pr-2 text-right">{WEEKDAY_LABELS[wd]}</span>
                {row.map((v, h) => (
                  <span
                    key={h}
                    title={`${WEEKDAY_LABELS[wd]} ${hourLabel(h)} — ${formatDuration(v)}`}
                    className={`h-5 flex-1 rounded-xs ${v > 0 ? '' : 'border border-separator'}`}
                    style={v > 0 ? { background: SEQUENTIAL_HUE, opacity: 0.15 + (v / max) * 0.85 } : undefined}
                  />
                ))}
              </div>
            );
          })}

          {/* Magnitude needs a scale, not just a hue. */}
          <div className="mt-3 flex items-center gap-2 pl-10">
            <span>0</span>
            {[0.15, 0.35, 0.55, 0.75, 1].map(o => (
              <span key={o} aria-hidden className="h-2.5 w-6 rounded-xs" style={{ background: SEQUENTIAL_HUE, opacity: o }} />
            ))}
            <span>{formatDuration(max)}</span>
          </div>
        </div>
      </div>
    </ChartCard>
  );
}
