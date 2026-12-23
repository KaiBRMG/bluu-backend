'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, StickyNote, X } from 'lucide-react';
import { Button, Card, Input, Kbd, Label, TextField } from '@heroui/react';
import { Button as RowButton } from 'react-aria-components';
import { TextQuestion } from '@/components/public/FormFields';
import {
  LIMITS_INTRO,
  LIMIT_EXTRA_KEY,
  LIMIT_ITEMS,
  limitKey,
  limitNoteKey,
  limitTally,
  type Answers,
} from '@/lib/creatorOnboarding';
import { cn } from '@/lib/utils';

interface LimitsDeckProps {
  answers: Answers;
  onChange: (id: string, value: string) => void;
  /** Deck position: 0..LIMIT_ITEMS.length-1 are cards, LIMIT_ITEMS.length is the wrap-up. */
  position: number;
  onPosition: (next: number) => void;
}

/**
 * Part II as a deck, not a 25-row table.
 *
 * The source form was a Y/N grid with a notes column — the single most tedious
 * block of the old onboarding. Here each kind of content is one card with two
 * large answers; tapping one records it and moves on, so the whole part is 25
 * taps. `Y` / `N` answer from the keyboard and `←` steps back. A note is one tap
 * away on every card but never in the way.
 *
 * The tally rail under the card is the progress bar AND the navigation: one
 * tick per item, filled by answer (accent = yes, grey = no, hollow = not yet),
 * and any tick jumps straight to its card — which is how someone changes their
 * mind about item 4 from item 20 without paging back.
 */
export function LimitsDeck({ answers, onChange, position, onPosition }: LimitsDeckProps) {
  const [noteOpen, setNoteOpen] = useState(false);
  const advanceTimer = useRef<number | null>(null);
  const onWrapUp = position >= LIMIT_ITEMS.length;
  const item = LIMIT_ITEMS[Math.min(position, LIMIT_ITEMS.length - 1)];
  const answer = answers[limitKey(item.id)] ?? '';
  const note = answers[limitNoteKey(item.id)] ?? '';

  const { yes: yesCount, no: noCount, open: openCount } = limitTally(answers);

  const go = (next: number) => {
    if (advanceTimer.current) window.clearTimeout(advanceTimer.current);
    setNoteOpen(false);
    onPosition(Math.max(0, Math.min(LIMIT_ITEMS.length, next)));
  };

  const choose = (v: 'Yes' | 'No') => {
    onChange(limitKey(item.id), v);
    // A beat to see the choice land, then the next card — unless a note is
    // open, in which case they are clearly not done with this one.
    if (advanceTimer.current) window.clearTimeout(advanceTimer.current);
    if (!noteOpen) advanceTimer.current = window.setTimeout(() => go(position + 1), 220);
  };

  // Keyboard: Y / N answer, ← back, → forward (only past answered cards).
  useEffect(() => {
    if (onWrapUp) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'y') choose('Yes');
      else if (k === 'n') choose('No');
      else if (e.key === 'ArrowLeft') go(position - 1);
      else if (e.key === 'ArrowRight' && answer) go(position + 1);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useEffect(
    () => () => {
      if (advanceTimer.current) window.clearTimeout(advanceTimer.current);
    },
    [],
  );

  const rail = (
    <div className="flex flex-col gap-2">
      <div className="flex gap-[3px]" role="group" aria-label="Your answers so far — pick one to change it">
        {LIMIT_ITEMS.map((it, i) => {
          const a = answers[limitKey(it.id)];
          const current = !onWrapUp && i === position;
          return (
            <RowButton
              key={it.id}
              onPress={() => go(i)}
              aria-label={`${it.label}${it.detail ? `, ${it.detail}` : ''}: ${a ?? 'not answered'}`}
              aria-current={current ? 'step' : undefined}
              className="relative h-6 flex-1 cursor-pointer rounded-sm outline-none data-[focus-visible]:ring-2 data-[focus-visible]:ring-focus"
            >
              <span
                className={cn(
                  'absolute inset-x-0 top-1/2 -translate-y-1/2 rounded-full transition-all duration-150',
                  current ? 'h-2.5 outline-2 outline-offset-2 outline-foreground' : 'h-1.5',
                  a === 'Yes' ? 'bg-accent' : a === 'No' ? 'bg-muted' : 'border border-muted',
                )}
              />
            </RowButton>
          );
        })}
      </div>
      <p className="flex items-center gap-3 text-xs text-muted tabular-nums">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block size-2 rounded-full bg-accent" aria-hidden />
          {yesCount} yes
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block size-2 rounded-full bg-muted" aria-hidden />
          {noCount} no
        </span>
        <span className="ml-auto">{openCount} to go</span>
      </p>
    </div>
  );

  if (onWrapUp) {
    return (
      <div className="flex flex-col gap-8">
        {rail}
        <TextQuestion
          label="Any other kinks or content you’re happy to create?"
          hint="Anything the list above didn’t cover."
          optional
          rows={4}
          maxLength={1500}
          value={answers[LIMIT_EXTRA_KEY] ?? ''}
          onChange={(v) => onChange(LIMIT_EXTRA_KEY, v)}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-7">
      {position === 0 && !answer && (
        <p className="max-w-[60ch] text-base leading-relaxed text-muted">{LIMITS_INTRO}</p>
      )}

      {rail}

      <Card key={item.id} role="region" aria-live="polite" aria-label={item.label} className="gap-6 p-5 sm:p-7">
        {/* Only once there is somewhere to go back to — an empty row here
            would pad the first card's top. */}
        {position > 0 && (
          <Button variant="ghost" size="sm" onPress={() => go(position - 1)} className="-mb-2 self-end">
            <ArrowLeft className="size-4" aria-hidden />
            Previous
          </Button>
        )}

        <div>
          <h2 className="text-2xl font-semibold text-balance sm:text-3xl">{item.label}</h2>
          {item.detail && <p className="mt-1.5 text-base text-muted">{item.detail}</p>}
        </div>

        {/* Buttons, not radios: pressing the answer that is already chosen has
            to carry on to the next card, and a chosen radio does nothing. */}
        <div className="grid grid-cols-2 gap-3" role="group" aria-label={`${item.label}${item.detail ? `, ${item.detail}` : ''}`}>
          {(['Yes', 'No'] as const).map((v) => {
            const on = answer === v;
            const Icon = v === 'Yes' ? Check : X;
            return (
              <Button
                key={v}
                fullWidth
                aria-pressed={on}
                variant={on ? (v === 'Yes' ? 'primary' : 'secondary') : 'outline'}
                onPress={() => choose(v)}
                className={cn('h-16 text-lg', on && v === 'No' && 'ring-2 ring-muted ring-inset')}
              >
                <Icon className="size-5" aria-hidden />
                {v}
                <Kbd className="ml-1 hidden sm:inline-flex" aria-hidden><Kbd.Content>{v[0]}</Kbd.Content></Kbd>
              </Button>
            );
          })}
        </div>

        {noteOpen || note ? (
          <TextField
            fullWidth
            variant="secondary"
            autoFocus={noteOpen && !note}
            value={note}
            onChange={(v) => onChange(limitNoteKey(item.id), v)}
          >
            <Label>Note for the chat team</Label>
            <Input maxLength={300} placeholder="e.g. only with a mask on, only clean, extra cost…" />
          </TextField>
        ) : (
          <Button variant="ghost" size="sm" onPress={() => setNoteOpen(true)} className="self-start">
            <StickyNote className="size-4" aria-hidden />
            Add a note
          </Button>
        )}
      </Card>
    </div>
  );
}
