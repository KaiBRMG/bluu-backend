'use client';

import { Coffee } from 'lucide-react';
import { Button, Card, Tooltip } from '@heroui/react';
import { useTimeTracking } from '@/hooks/useTimeTracking';
import { useBootPhase } from '@/contexts/BootLoaderContext';
import { STATE_CONFIG } from '@/lib/stateColors';
import { BREAK_BLOCKED_TOOLTIP } from '@/lib/shiftBreakPolicy';
import { ClockOutButton } from '@/components/ClockOutButton';
import { formatHms } from '@/components/frame/headerTimerMath';

/**
 * The shift on Home: state (icon and word, never colour alone), the time, and
 * the one or two things the reader can do next. Clock Out goes through
 * `ClockOutButton`, which carries the outstanding-tasks guard (tasks.md).
 *
 * The only Home part that reads the full tracking context, so the 1 Hz tick
 * re-renders this card and nothing else on the page.
 */
export function ShiftCard() {
  const {
    displayState,
    elapsedSeconds,
    breakRemainingSeconds,
    breakBlock,
    startTracking,
    startBreak,
    endBreak,
    isLoading,
    isHydrating,
  } = useTimeTracking();

  useBootPhase('home-timetracking', isHydrating);

  const config = STATE_CONFIG[displayState];
  const isOnBreak = displayState === 'on-break';
  const timerSeconds = isOnBreak && breakRemainingSeconds !== null ? breakRemainingSeconds : elapsedSeconds;

  return (
    <Card>
      <Card.Header className="flex-row items-center gap-2">
        <config.Icon className="size-4 shrink-0" style={{ color: config.color }} aria-hidden />
        <Card.Title>{config.label}</Card.Title>
        {isOnBreak && <span className="text-sm text-muted">break time left</span>}
      </Card.Header>
      <Card.Content className="flex flex-row flex-wrap items-center justify-between gap-4">
        <p className="font-mono text-3xl font-semibold tabular-nums">{formatHms(timerSeconds)}</p>

        <div className="flex flex-wrap items-center gap-2">
          {displayState === 'clocked-out' && (
            <Button variant="primary" onPress={() => void startTracking()} isDisabled={isLoading} isPending={isLoading}>
              {isLoading ? 'Starting…' : 'Clock In'}
            </Button>
          )}

          {displayState === 'working' && (
            <>
              {breakBlock ? (
                // A disabled button takes no hover or focus, so the trigger
                // wrapper is what carries the reason.
                <Tooltip>
                  <Tooltip.Trigger aria-label={`Break unavailable. ${BREAK_BLOCKED_TOOLTIP}`} className="rounded-full">
                    <Button variant="secondary" isDisabled>
                      <Coffee className="size-4" aria-hidden />
                      Break
                    </Button>
                  </Tooltip.Trigger>
                  <Tooltip.Content placement="top" className="max-w-[16rem]">{BREAK_BLOCKED_TOOLTIP}</Tooltip.Content>
                </Tooltip>
              ) : (
                <Button variant="secondary" onPress={() => void startBreak()} isDisabled={isLoading}>
                  <Coffee className="size-4" aria-hidden />
                  {isLoading ? 'Starting…' : 'Break'}
                </Button>
              )}
              <ClockOutButton stoppingLabel="Stopping…" />
            </>
          )}

          {isOnBreak && (
            <Button variant="secondary" onPress={() => void endBreak()} isDisabled={isLoading} isPending={isLoading}>
              {isLoading ? 'Ending…' : 'End Break'}
            </Button>
          )}
        </div>
      </Card.Content>
    </Card>
  );
}
