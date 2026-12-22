'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Coffee, Info, Pause } from 'lucide-react';
import { useTimeTracking } from '@/hooks/useTimeTracking';
import { useDayTotal } from '@/hooks/useDayTotal';
import { Button, Card, Tooltip } from '@heroui/react';
import { ClockOutButton } from '@/components/ClockOutButton';
import { STATE_CONFIG } from '@/lib/stateColors';
import { formatHms } from '@/components/frame/headerTimerMath';
import { formatClock } from '@/lib/shiftOverview';
import { BREAK_BLOCKED_TOOLTIP } from '@/lib/shiftBreakPolicy';
import {
  SEGMENT_KINDS,
  SEGMENT_LABEL,
  formatDuration,
  type Segment,
  type SegmentKind,
} from '@/lib/timesheet/daySegments';
import { ShiftRing } from './ShiftRing';
import { SegmentSwatch } from './SegmentSwatch';
import type { TodayModel } from './useTodayModel';

/** Where today's shift stands, in words. Null when there is no shift today. */
function shiftStatus(shift: TodayModel['shift'], now: number, tz: string): string | null {
  if (!shift) return null;
  if (now < shift.start) return `Starts in ${formatDuration((shift.start - now) / 1000)}`;
  if (now < shift.end) return `${formatDuration((shift.end - now) / 1000)} left`;
  return `Ended at ${formatClock(shift.end, tz)}`;
}

interface TimeInstrumentProps {
  model: TodayModel;
  timezone: string;
}

/**
 * The page's reason to exist: state, the live clock inside the day's ring, and
 * beside it the actions and what is left (shift, break, today's make-up).
 *
 * This component re-renders every second with the clock; the ring is memoised
 * on minute-resolution props so it does not.
 */
export function TimeInstrument({ model, timezone }: TimeInstrumentProps) {
  const {
    displayState,
    elapsedSeconds,
    breakUsedSeconds,
    breakAllowanceSeconds,
    breakBlock,
    startTracking,
    pauseTracking,
    resumeFromPause,
    startBreak,
    endBreak,
    isLoading,
    isHydrating,
  } = useTimeTracking();
  const dayTotalSeconds = useDayTotal(timezone);

  const config = STATE_CONFIG[displayState];
  const active = displayState !== 'clocked-out';
  const breakRemaining = Math.max(0, breakAllowanceSeconds - breakUsedSeconds);

  const [hovered, setHovered] = useState<Segment | null>(null);
  const onHover = useCallback((seg: Segment | null) => setHovered(seg), []);

  const { shift, span, now, totals, segments } = model;
  const shiftLine = shiftStatus(shift, now, timezone);

  // One sentence for the ring image, at minute resolution — never per second,
  // or the memoised ring would re-render with the clock.
  const ringLabel = useMemo(() => {
    const counted = formatDuration(totals.working + totals.break);
    const parts = [`${config.label}. ${counted} counted today`];
    if (shift) {
      parts.push(`against a ${formatClock(shift.start, timezone)} to ${formatClock(shift.end, timezone)} shift`);
      if (shiftLine) parts.push(shiftLine.toLowerCase());
    }
    if (totals['not-counted'] > 0) parts.push(`${formatDuration(totals['not-counted'])} not counted`);
    return `${parts.join(', ')}.`;
  }, [config.label, totals, shift, shiftLine, timezone]);

  // Acting on a button unmounts it (the row is rendered per state), dropping
  // focus to <body>. Re-home it onto the action that replaced it — but only if
  // nothing else has claimed focus first.
  const actionRowRef = useRef<HTMLDivElement>(null);
  const didMountRef = useRef(false);
  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    if (isLoading || isHydrating) return;
    if (document.activeElement && document.activeElement !== document.body) return;
    actionRowRef.current?.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus();
  }, [displayState, isLoading, isHydrating]);

  const breakdown = SEGMENT_KINDS.filter(k => k === 'working' || totals[k] > 0);
  const emptyDay = !active && segments.length === 0 && !model.loading;

  return (
    <Card role="region" aria-label="Clock" className="@container p-6">
      <div className="flex flex-col items-center gap-8 @[38rem]:flex-row @[38rem]:items-center @[38rem]:gap-10">
        {/* ── The ring, with the state and the clock at its centre ── */}
        <div className="relative shrink-0 w-[300px] max-w-full aspect-square">
          <ShiftRing
            span={span}
            shift={shift}
            segments={segments}
            now={now}
            timezone={timezone}
            label={ringLabel}
            hovered={hovered}
            onHover={onHover}
          />
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-2">
            {/* Announced on transition; the clock is deliberately outside this region. */}
            <div className="flex items-center gap-1.5" role="status">
              <config.Icon aria-hidden="true" className="size-4 shrink-0" style={{ color: config.color }} />
              <span className="text-sm font-medium" style={{ color: config.color }}>{config.label}</span>
            </div>
            <div
              className="mt-1 text-5xl font-bold tabular-nums tracking-tight"
              aria-live="off"
              style={{ opacity: displayState === 'on-break' ? 0.35 : 1, transition: 'opacity 120ms ease-out' }}
            >
              <span className="sr-only">Current session time: </span>
              {formatHms(Math.max(0, Math.floor(elapsedSeconds)))}
            </div>
            <div className="mt-2 h-4 text-xs text-muted tabular-nums" aria-hidden={hovered ? 'true' : undefined}>
              {hovered ? (
                <span className="inline-flex items-center gap-1.5 text-foreground">
                  <SegmentSwatch kind={hovered.kind} />
                  {SEGMENT_LABEL[hovered.kind]} · {formatClock(hovered.startMs, timezone)}–{formatClock(hovered.endMs, timezone)}
                  {' · '}{formatDuration((hovered.endMs - hovered.startMs) / 1000)}
                </span>
              ) : (
                <>Today {formatHms(Math.max(0, Math.floor(dayTotalSeconds)))}</>
              )}
            </div>
          </div>
        </div>

        {/* ── Actions and what is left ── */}
        <div className="w-full min-w-0 flex-1 flex flex-col gap-6">
          <div>
            <div ref={actionRowRef} className="flex flex-wrap items-center gap-3">
              {displayState === 'clocked-out' && (
                <Button variant="primary" onPress={() => void startTracking()} isDisabled={isLoading || isHydrating}>
                  {isHydrating ? 'Loading…' : isLoading ? 'Starting…' : 'Clock In'}
                </Button>
              )}

              {displayState === 'working' && (
                <>
                  <Button variant="secondary" onPress={() => void pauseTracking()} isDisabled={isLoading}>
                    <Pause aria-hidden className="size-4" />
                    {isLoading ? 'Pausing…' : 'Pause'}
                  </Button>
                  {breakBlock ? (
                    // A disabled button takes no hover or focus, so the trigger
                    // wrapper is what carries the reason.
                    <Tooltip>
                      <Tooltip.Trigger aria-label={`Break unavailable. ${BREAK_BLOCKED_TOOLTIP}`} className="rounded-full">
                        <Button variant="secondary" isDisabled>
                          <Coffee aria-hidden className="size-4" />
                          Break
                        </Button>
                      </Tooltip.Trigger>
                      <Tooltip.Content placement="top" className="max-w-[16rem]">{BREAK_BLOCKED_TOOLTIP}</Tooltip.Content>
                    </Tooltip>
                  ) : (
                    <Button variant="secondary" onPress={() => void startBreak()} isDisabled={isLoading}>
                      <Coffee aria-hidden className="size-4" />
                      {isLoading ? 'Starting…' : 'Break'}
                    </Button>
                  )}
                </>
              )}

              {displayState === 'on-break' && (
                <Button variant="secondary" onPress={() => void endBreak()} isDisabled={isLoading}>
                  {isLoading ? 'Ending…' : 'End Break'}
                </Button>
              )}

              {displayState === 'paused' && (
                <Button variant="primary" onPress={() => void resumeFromPause()} isDisabled={isLoading}>
                  {isLoading ? 'Resuming…' : 'Resume'}
                </Button>
              )}

              {(displayState === 'working' || displayState === 'paused') && (
                <span className="@[38rem]:ml-auto">
                  <ClockOutButton />
                </span>
              )}
            </div>

            {displayState === 'idle' && (
              <p className="text-sm text-muted">No activity detected. Timer will resume when you return.</p>
            )}
            {active && (
              <p className="mt-3 flex items-center gap-1.5 text-xs text-muted">
                <Info aria-hidden="true" className="size-3.5 shrink-0" />
                You must explicitly clock out to save your time
              </p>
            )}
          </div>

          <dl className="flex flex-col divide-y divide-separator border-y border-separator">
            {shift && (
              <div className="flex items-baseline justify-between gap-4 py-3">
                <dt className="text-xs font-medium text-muted">Shift</dt>
                <dd className="text-right">
                  <span className="text-sm font-medium tabular-nums">
                    {formatClock(shift.start, timezone)} – {formatClock(shift.end, timezone)}
                  </span>
                  <span className="block text-xs text-muted tabular-nums">
                    {shiftLine}
                    {active && breakBlock && (
                      breakBlock.reason === 'shift-start'
                        ? ` · Breaks open at ${formatClock(breakBlock.end, timezone)}`
                        : ' · No breaks in the last hour'
                    )}
                  </span>
                </dd>
              </div>
            )}

            {active && (
              <div className="flex items-baseline justify-between gap-4 py-3">
                <dt className="text-xs font-medium text-muted">Break remaining</dt>
                <dd
                  className="text-2xl font-semibold tabular-nums text-muted"
                  style={{
                    color: displayState !== 'on-break'
                      ? undefined
                      : breakRemaining === 0
                        ? STATE_CONFIG['clocked-out'].color
                        : STATE_CONFIG['on-break'].color,
                    transition: 'color 120ms ease-out',
                  }}
                >
                  {formatHms(Math.floor(breakRemaining))}
                </dd>
              </div>
            )}

            <div className="py-3">
              <dt className="text-xs font-medium text-muted">Today</dt>
              <dd className="mt-2">
                {emptyDay ? (
                  <p className="text-sm text-muted">Nothing tracked yet today.</p>
                ) : (
                  <ul className="grid grid-cols-2 gap-x-6 gap-y-1.5 @[52rem]:grid-cols-3">
                    {breakdown.map((kind: SegmentKind) => (
                      <li key={kind} className="flex items-center justify-between gap-3 text-sm">
                        <span className="inline-flex items-center gap-2 text-foreground">
                          <SegmentSwatch kind={kind} />
                          {SEGMENT_LABEL[kind]}
                        </span>
                        <span className="tabular-nums">{formatDuration(totals[kind])}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </dd>
            </div>
          </dl>
        </div>
      </div>
    </Card>
  );
}
