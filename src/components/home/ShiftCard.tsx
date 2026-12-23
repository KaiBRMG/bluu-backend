'use client';

import { Button, Card, Link, Skeleton } from '@heroui/react';
import { useTimeTracking } from '@/hooks/useTimeTracking';
import { useBootPhase } from '@/contexts/BootLoaderContext';
import { STATE_CONFIG } from '@/lib/stateColors';
import { ClockOutButton } from '@/components/ClockOutButton';
import { formatHms } from '@/components/frame/headerTimerMath';
import { BreakButton } from '@/components/time-tracking/BreakButton';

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

  // Until the shift is known the context reads as clocked out: no state, no
  // Clock In. Shaped to the card below.
  if (isHydrating) {
    return (
      <Card aria-busy="true" aria-label="Loading your shift">
        <Card.Header><Skeleton className="h-6 w-32 rounded-md" /></Card.Header>
        <Card.Content className="flex flex-row items-center justify-between gap-4">
          <Skeleton className="h-9 w-36 rounded-md" />
          <Skeleton className="h-9 w-24 rounded-full" />
        </Card.Content>
      </Card>
    );
  }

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
        <p className="text-3xl font-bold tabular-nums tracking-tight">{formatHms(timerSeconds)}</p>

        <div className="flex flex-wrap items-center gap-2">
          {displayState === 'clocked-out' && (
            <Button variant="primary" onPress={() => void startTracking()} isDisabled={isLoading} isPending={isLoading}>
              {isLoading ? 'Starting…' : 'Clock In'}
            </Button>
          )}

          {displayState === 'working' && (
            <>
              <BreakButton blocked={!!breakBlock} isLoading={isLoading} onStart={startBreak} />
              <ClockOutButton stoppingLabel="Stopping…" />
            </>
          )}

          {isOnBreak && (
            <Button variant="secondary" onPress={() => void endBreak()} isDisabled={isLoading} isPending={isLoading}>
              {isLoading ? 'Ending…' : 'End Break'}
            </Button>
          )}
        </div>

        {/* The two states with no button here say why, and where to go. */}
        {displayState === 'idle' && (
          <p className="basis-full text-sm text-muted">No activity detected. Timer will resume when you return.</p>
        )}
        {displayState === 'paused' && (
          <p className="basis-full text-sm text-muted">
            Your timer is paused. Resume or clock out on <Link href="/applications/time-tracking">Time Tracking</Link>.
          </p>
        )}
      </Card.Content>
    </Card>
  );
}
