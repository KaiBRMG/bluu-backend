type ClockPhase = 'calm' | 'notice' | 'warn' | 'last' | 'over';

/**
 * How the clock looks by time left. Colour is never the only signal: every phase
 * also changes the words over the numerals, and the late ones the border's weight.
 */
export const CLOCK_PHASE: Record<ClockPhase, { box: string; digits: string; label: string }> = {
  calm: { box: 'border-separator', digits: '', label: 'Time left' },
  notice: { box: 'border-muted', digits: '', label: 'Under 10 minutes left' },
  warn: { box: 'border-warning border-b-2 lg:border-2', digits: 'text-warning-soft-foreground', label: 'Under 5 minutes left' },
  last: { box: 'border-danger border-b-2 lg:border-2', digits: 'text-danger-soft-foreground', label: 'Last minute' },
  over: { box: 'border-danger border-b-2 lg:border-2', digits: 'text-danger-soft-foreground', label: "Time's up" },
};

export function phaseFor(remainingMs: number): ClockPhase {
  if (remainingMs <= 0) return 'over';
  if (remainingMs <= 60_000) return 'last';
  if (remainingMs <= 5 * 60_000) return 'warn';
  if (remainingMs <= 10 * 60_000) return 'notice';
  return 'calm';
}
