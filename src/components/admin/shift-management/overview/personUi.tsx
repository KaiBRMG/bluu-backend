'use client';

import { STATE_CONFIG } from '@/lib/stateColors';
import type { AttentionTone, LiveSession } from '@/lib/shiftOverview';

const TONE: Record<AttentionTone, { dot: string; word: string }> = {
  red: { dot: 'bg-danger', word: 'Urgent' },
  orange: { dot: 'bg-warning', word: 'Needs a look' },
  yellow: { dot: 'bg-muted', word: 'Review' },
};

/** How pressing a queue line is; the word is there for screen readers. */
export function ToneDot({ tone }: { tone: AttentionTone }) {
  return (
    <>
      <span aria-hidden className={`size-2 shrink-0 rounded-full ${TONE[tone].dot}`} />
      <span className="sr-only">{TONE[tone].word}:</span>
    </>
  );
}

/** The timer's own vocabulary for a live state — colour from STATE_CONFIG, plus the word. */
export function LiveStateLabel({ session, since }: { session: LiveSession | undefined; since?: string }) {
  const cfg = STATE_CONFIG[session ? session.currentState : 'clocked-out'];
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted">
      <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: cfg.color }} />
      <span className="text-foreground">{cfg.label}</span>
      {since && <span className="tabular-nums">· {since}</span>}
    </span>
  );
}
