'use client';

import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { Button, Card, Chip, Description, Kbd, Label, Skeleton, Spinner, TextArea, TextField } from '@heroui/react';
import { LoadError } from '@/components/states/LoadError';
import { MAX_ANSWER_LENGTH, type TestDef } from '@/lib/training/modules';
import type { SequenceResponse, TestResponse } from '@/lib/training/types';
import { cn } from '@/lib/utils';
import { api, ApiError, isRetryable } from '../_lib/api';
import type { ScreenShare } from '../_lib/useScreenShare';
import { RoomFrame } from './RoomFrame';

interface SequenceRoomProps {
  initial: TestResponse;
  moduleId: string;
  test: TestDef;
  now: () => number;
  /** `unsaved`: an answer never reached the server. */
  onEnded: (kind: 'time' | 'finished', filled: number, unsaved?: boolean) => void;
  share: ScreenShare;
  recordingFailing: boolean;
}

type SaveState = 'saved' | 'unsaved' | 'saving' | 'error' | 'stopped';

const DEBOUNCE_MS = 1200;
const RETRY_MS = 4000;
/** How long the room waits for answers still being saved before it hands over at the end. */
const FLUSH_WAIT_MS = 8000;

/**
 * T7 — Spot the Mistake. One clock for the whole test (`count × perImageMs`, like every other
 * test), and the images one at a time: Next shows the next one. Every image already shown stays
 * on the page in a column with its answer, so a candidate can go back and change one — the brief
 * recommends seeing them all first, as fast as they can, and only then going back.
 *
 * The server sends only the images shown so far (nothing past them is signed), and accepts an
 * answer for any of those until the clock ends. Each answer saves as it is typed; "Saved" is said
 * only when the server said so, and a save that keeps failing says that too.
 */
export function SequenceRoom({ initial, moduleId, test, now, onEnded, share, recordingFailing }: SequenceRoomProps) {
  const attempt = initial.attempt!;
  const seqDef = test.sequence!;
  const base = `/api/training/modules/${moduleId}/tests/${test.id}`;

  const [images, setImages] = useState<SequenceResponse['images']>([]);
  const [loadError, setLoadError] = useState('');
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [status, setStatus] = useState<Record<number, SaveState>>({});
  const [revealing, setRevealing] = useState(false);
  const [nextError, setNextError] = useState('');
  const [expired, setExpired] = useState(false);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [finishError, setFinishError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  // What each answer holds now, what the server last confirmed, and its pending timer — read from
  // timers and from the hand-over, which must see the latest values, not a render's.
  const latest = useRef(new Map<number, string>());
  const sent = useRef(new Map<number, string>());
  const timers = useRef(new Map<number, number>());
  const inflight = useRef(new Set<number>());
  const focusIndex = useRef<number | null>(null);

  const screenLocked = attempt.recording && !share.stream && !expired;
  const locked = expired || finishing || screenLocked;

  const apply = useCallback((res: SequenceResponse) => {
    setImages(res.images);
    setAnswers((prev) => {
      const next = { ...prev };
      for (const img of res.images) {
        if (!latest.current.has(img.index)) {
          latest.current.set(img.index, img.answer);
          sent.current.set(img.index, img.answer);
          next[img.index] = img.answer;
        }
      }
      return next;
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    api<SequenceResponse>(`${base}/sequence`)
      .then((res) => {
        if (cancelled) return;
        apply(res);
        setLoadError('');
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(err instanceof ApiError ? err.message : 'Could not load the images.');
      });
    return () => {
      cancelled = true;
    };
  }, [base, apply, reloadKey]);

  const unsaved = () => [...latest.current].some(([i, text]) => sent.current.get(i) !== text);

  async function save(index: number) {
    timers.current.delete(index);
    if (inflight.current.has(index)) return;
    const text = latest.current.get(index) ?? '';
    if (sent.current.get(index) === text) {
      setStatus((s) => ({ ...s, [index]: 'saved' }));
      return;
    }
    inflight.current.add(index);
    setStatus((s) => ({ ...s, [index]: 'saving' }));
    try {
      await api(`${base}/answer`, { method: 'POST', body: { index, text } });
      sent.current.set(index, text);
      setStatus((s) => ({ ...s, [index]: latest.current.get(index) === text ? 'saved' : 'unsaved' }));
    } catch (err) {
      if (isRetryable(err) && !(err instanceof ApiError && err.status === 409)) {
        setStatus((s) => ({ ...s, [index]: 'error' }));
        timers.current.set(index, window.setTimeout(() => void save(index), RETRY_MS));
      } else {
        // Refused for good (time is up, training ended): sending it again would only repeat the refusal.
        setStatus((s) => ({ ...s, [index]: 'stopped' }));
      }
    } finally {
      inflight.current.delete(index);
    }
    if (latest.current.get(index) !== sent.current.get(index) && !timers.current.has(index) && !expired) {
      timers.current.set(index, window.setTimeout(() => void save(index), DEBOUNCE_MS));
    }
  }

  function schedule(index: number, delay: number) {
    const t = timers.current.get(index);
    if (t) window.clearTimeout(t);
    timers.current.set(index, window.setTimeout(() => void save(index), delay));
  }

  /** Sends every answer that has not reached the server, now, and waits a little for them to land. */
  async function flush() {
    for (const [i, t] of timers.current) {
      window.clearTimeout(t);
      timers.current.delete(i);
    }
    await Promise.all([...latest.current.keys()].map((i) => save(i)));
    for (let waited = 0; inflight.current.size > 0 && waited < FLUSH_WAIT_MS; waited += 200) {
      await new Promise((r) => window.setTimeout(r, 200));
    }
  }

  const handOver = useEffectEvent(async (kind: 'time' | 'finished') => {
    await flush();
    onEnded(kind, 0, unsaved());
  });
  useEffect(() => {
    if (expired) void handOver('time');
  }, [expired]);

  useEffect(
    () => () => {
      for (const t of timers.current.values()) window.clearTimeout(t);
    },
    [],
  );

  async function next() {
    if (locked || revealing) return;
    setRevealing(true);
    setNextError('');
    try {
      const res = await api<SequenceResponse>(`${base}/sequence/next`, { method: 'POST' });
      focusIndex.current = res.images.length - 1;
      apply(res);
    } catch (err) {
      setNextError(err instanceof ApiError ? err.message : 'Could not show the next image. Try again.');
    } finally {
      setRevealing(false);
    }
  }

  // A newly shown image is scrolled to and its answer focused, so the candidate can type straight away.
  useEffect(() => {
    const i = focusIndex.current;
    if (i === null || i >= images.length) return;
    focusIndex.current = null;
    const card = document.getElementById(`t7-image-${i}`);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    card?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    card?.querySelector('textarea')?.focus({ preventScroll: true });
  }, [images.length]);

  async function finishEarly() {
    setFinishing(true);
    setFinishError('');
    try {
      await flush();
      await api(`${base}/finish`, { method: 'POST' });
      onEnded('finished', 0, unsaved());
    } catch (err) {
      setFinishing(false);
      setConfirmFinish(false);
      setFinishError(err instanceof ApiError ? err.message : 'Could not finish. Try again.');
    }
  }

  const answered = images.filter((img) => (answers[img.index] ?? '').trim()).length;
  const allShown = images.length >= seqDef.count;
  const perImage = Math.round(seqDef.perImageMs / 1000);

  return (
    <RoomFrame
      test={test}
      attempt={attempt}
      now={now}
      share={share}
      screenLocked={screenLocked}
      expired={expired}
      onExpire={() => setExpired(true)}
      recordingWarning={recordingFailing ? 'Your screen recording is not reaching us. Check your connection.' : null}
      progress={{
        value: answered,
        total: seqDef.count,
        text: `${answered} of ${seqDef.count} answered`,
        label: 'Images answered',
        note: `${images.length} of ${seqDef.count} shown`,
      }}
      finish={{
        label: 'Finish',
        body: `You have answered ${answered} of ${seqDef.count} images${
          allShown ? '' : `, and ${seqDef.count - images.length} have not been shown yet`
        }. Once you finish you cannot change anything.`,
        cancelLabel: 'Keep going',
        isOpen: confirmFinish,
        onOpenChange: setConfirmFinish,
        pending: finishing,
        error: finishError,
        onConfirm: () => void finishEarly(),
      }}
    >
      <p className="mt-2 max-w-prose text-base">
        Allow about {perImage} seconds per image, then press Next. See them all first, then come back to any answer you
        want to change.
      </p>

      {expired && (
        <Card role="status" className="mt-6 px-5 text-sm">Time&apos;s up. Saving your last answers…</Card>
      )}

      {loadError && images.length === 0 ? (
        <div className="mt-8">
          <LoadError message={loadError} onRetry={() => setReloadKey((k) => k + 1)} />
        </div>
      ) : images.length === 0 ? (
        <div className="mt-8" role="status">
          <span className="sr-only">Loading the first image…</span>
          <Skeleton className="h-96 rounded-3xl" />
        </div>
      ) : (
        <ol className="mt-8 flex flex-col gap-6" aria-label="Images">
          {images.map((img) => {
            const latestCard = img.index === images.length - 1;
            const hasAnswer = !!(answers[img.index] ?? '').trim();
            return (
              <li key={img.index} id={`t7-image-${img.index}`} className="scroll-mt-44 lg:scroll-mt-24">
                <Card className="gap-4 p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-semibold tabular-nums">Image {img.index + 1} of {seqDef.count}</h2>
                    {/* The landmark for the go-back pass: which ones still need an answer. Words, not only a tint. */}
                    <Chip size="sm" color={hasAnswer ? 'success' : 'default'}>
                      {hasAnswer && <Check className="size-3" aria-hidden />}
                      <Chip.Label>{hasAnswer ? 'Answered' : 'No answer yet'}</Chip.Label>
                    </Chip>
                  </div>
                  <div className="grid min-h-40 place-items-center overflow-hidden rounded-xl border border-border bg-background">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={img.imageUrl}
                      alt={`Image ${img.index + 1} of ${seqDef.count}`}
                      // The newest image is the one being studied; earlier ones are for checking an answer, so they
                      // take less height and going back stays a scan rather than a long scroll.
                      className={cn('w-auto max-w-full object-contain', latestCard ? 'max-h-[60dvh]' : 'max-h-72')}
                    />
                  </div>
                  <TextField
                    fullWidth
                    variant="secondary"
                    value={answers[img.index] ?? ''}
                    isReadOnly={locked}
                    onChange={(text) => {
                      setAnswers((a) => ({ ...a, [img.index]: text }));
                      latest.current.set(img.index, text);
                      setStatus((s) => ({ ...s, [img.index]: 'unsaved' }));
                      schedule(img.index, DEBOUNCE_MS);
                    }}
                    onBlur={() => schedule(img.index, 0)}
                    onKeyDown={(e) => {
                      // Moving fast is the point: Ctrl/⌘+Enter on the newest answer goes to the next image.
                      if (latestCard && !allShown && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                        e.preventDefault();
                        void next();
                      }
                    }}
                  >
                    <Label>What is wrong with this image?</Label>
                    <TextArea rows={3} maxLength={MAX_ANSWER_LENGTH} className="resize-none" />
                    <AnswerStatus state={status[img.index] ?? 'saved'} hasText={hasAnswer} />
                  </TextField>
                </Card>
              </li>
            );
          })}
        </ol>
      )}

      {images.length > 0 && (
        <div className="mt-6 flex flex-col items-start gap-3">
          {allShown ? (
            <Card className="px-5 text-base">
              All {seqDef.count} images shown. Use the time left to check your answers, or press Finish.
            </Card>
          ) : (
            <>
              <Button size="lg" isDisabled={locked} isPending={revealing} onPress={() => void next()}>
                {revealing ? <Spinner className="activity-spinner" color="current" size="sm" /> : <ArrowRight aria-hidden />}
                Next image ({images.length + 1} of {seqDef.count})
              </Button>
              <p className="hidden items-center gap-1.5 text-xs text-muted sm:flex">
                Or press <Kbd><Kbd.Content>Ctrl</Kbd.Content></Kbd> or <Kbd><Kbd.Content>⌘</Kbd.Content></Kbd> with{' '}
                <Kbd><Kbd.Content>Enter</Kbd.Content></Kbd> in your answer.
              </p>
            </>
          )}
          {nextError && <p role="alert" className="text-sm text-danger-soft-foreground">{nextError}</p>}
        </div>
      )}
    </RoomFrame>
  );
}

/** One answer's save state, in words. Quiet while it is fine; it only speaks up when something is wrong. */
function AnswerStatus({ state, hasText }: { state: SaveState; hasText: boolean }) {
  if (state === 'error' || state === 'stopped') {
    return (
      <Description className="min-h-4 text-danger-soft-foreground">
        <span role="alert">
          {state === 'error' ? 'Not saved yet. Trying again.' : 'This change arrived after time was up, so it was not saved.'}
        </span>
      </Description>
    );
  }
  const text = state === 'saving' ? 'Saving…' : state === 'unsaved' ? 'Unsaved changes' : hasText ? 'Saved' : '';
  return <Description className="min-h-4">{text}</Description>;
}
