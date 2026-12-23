'use client';

import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Card, Disclosure, Skeleton, Spinner, buttonVariants } from '@heroui/react';
import { ConfirmDialog } from '@/components/states/ConfirmDialog';
import { LoadError } from '@/components/states/LoadError';
import { UPLOAD_GRACE_MS, getModule, getTest, type TrainingModuleId } from '@/lib/training/modules';
import { SCREEN_CHECK_REFRESH_MS } from '@/lib/training/recording';
import type { ModuleResponse, RecordingSlots, TestResponse, TestSummary } from '@/lib/training/types';
import { api, ApiError, TRAINING_STOPPED, useServerClock, type StoppedDetail } from '../_lib/api';
import { minutesOf } from '../_lib/format';
import { ScreenRecorder, grabCheckFrame, pickRecordingType } from '../_lib/screenCapture';
import { useScreenShare } from '../_lib/useScreenShare';
import { useTabTitle } from '../_lib/useTabTitle';
import { ExplainerView } from './Brief';
import { Briefing } from './Briefing';
import { EditRoom } from './EditRoom';
import { ScreenCheck, type CheckState } from './ScreenCheck';
import { SequenceRoom } from './SequenceRoom';
import { Shell } from './Shell';
import { SignedInAside } from './SignedInAside';
import { TestRow } from './TestRow';

/** The screen check of one share: the server's verdict and the candidate's own confirmation. */
type ShareCheck = CheckState & { stream: MediaStream | null; atMs: number; confirmed: boolean };
const NO_CHECK: ShareCheck = { state: 'idle', error: '', stream: null, atMs: 0, confirmed: false };

type ModuleData = ModuleResponse;

interface Ended {
  title: string;
  kind: 'time' | 'finished' | 'ended';
  filled: number;
  total: number;
  /** The last thing typed (the task record, or T7's final answer) never reached the server. */
  unsaved: boolean;
}

/** What the end of a test says it saved — said out loud and written on the page, from one place. */
function endedSummary(e: Ended): string {
  if (e.kind === 'ended') return 'Everything you uploaded is kept.';
  if (e.total > 0) {
    return `${e.filled} of ${e.total} final images uploaded and saved.${e.unsaved ? ' Your last task-record changes did not reach us.' : ''}`;
  }
  return e.unsaved ? 'Your answers are saved, except the last one, which may not have reached us.' : 'Your answers are saved.';
}

/** How often the page asks whether a test has opened, while nothing is running. */
const WATCH_MS = 15_000;

const testBase = (moduleId: string, testId: string) => `/api/training/modules/${moduleId}/tests/${testId}`;

/**
 * The module for this candidate, and — if a test is mid-attempt — that test with
 * its source images, so the room can open straight onto a running clock.
 */
async function fetchModule(moduleId: string): Promise<{ res: ModuleData; task: TestResponse | null }> {
  const res = await api<ModuleData>(`/api/training/modules/${moduleId}`);
  const live = res.module.tests.find((t) => t.state === 'in-progress');
  const task = live ? await api<TestResponse>(testBase(moduleId, live.id)) : null;
  return { res, task };
}

/**
 * One training module for one candidate: the explainer, the run of tests, the
 * briefing for the open one and — once Start is confirmed — the room.
 *
 * Nothing here decides time. The admin opens a test; the server writes each
 * candidate's own deadline at Start; this component renders what it is told. It
 * watches for a test opening only while nothing is running (one `no-store`
 * request every 15 s, paused while the tab is hidden).
 *
 * It also owns the screen share and its recorder, above the room: the share is
 * checked before Start (the server refuses Start without a fresh check), and the
 * recorder must outlive the room long enough to flush its last segment.
 */
export function ModuleView({ moduleId }: { moduleId: TrainingModuleId }) {
  const router = useRouter();
  const def = getModule(moduleId)!;
  const [data, setData] = useState<ModuleData | null>(null);
  const [task, setTask] = useState<TestResponse | null>(null);
  const [error, setError] = useState('');
  const [missing, setMissing] = useState(false);
  // The team switched the module off while this page was open.
  const [stopped, setStopped] = useState(false);
  const [ended, setEnded] = useState<Ended | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [explainerOpen, setExplainerOpen] = useState<boolean | null>(null);
  const [announce, setAnnounce] = useState('');
  // The last recording segment is still uploading after the room has gone; the share is held until it lands.
  const [flushing, setFlushing] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const [confirmStart, setConfirmStart] = useState(false);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState('');
  const { sync, now } = useServerClock();
  const share = useScreenShare();
  // The check belongs to one share: a new share (or none) reads as unchecked and unconfirmed.
  const [check, setCheck] = useState<ShareCheck>(NO_CHECK);
  const recorder = useRef<ScreenRecorder | null>(null);
  const [recordingFailing, setRecordingFailing] = useState(false);
  const lastOpen = useRef<string | null>(null);

  const [refreshKey, setRefreshKey] = useState(0);
  const reload = useCallback(() => setRefreshKey((k) => k + 1), []);

  const apply = useCallback(
    (res: ModuleData) => {
      sync(res.nowMs);
      setData(res);
      // Say so when a test opens while the page is sitting there.
      const open = res.module.openTestId;
      if (open && open !== lastOpen.current && lastOpen.current !== null) {
        setAnnounce(`${getTest(moduleId, open)?.title ?? open} is now open.`);
        // A test just opened: the explainer steps aside for the briefing, even if it was opened by hand.
        // (It can still be reopened; this only fires on the moment of opening.)
        setExplainerOpen(false);
      }
      lastOpen.current = open ?? '';
    },
    [moduleId, sync],
  );

  useEffect(() => {
    let cancelled = false;
    fetchModule(moduleId)
      .then(({ res, task: live }) => {
        if (cancelled) return;
        if (live) sync(live.nowMs);
        apply(res);
        setTask(live);
        setError('');
        setMissing(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) router.replace('/training');
        else if (err instanceof ApiError && err.status === 404) setMissing(true);
        else setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
      });
    return () => {
      cancelled = true;
    };
  }, [moduleId, router, sync, apply, refreshKey]);

  // Watch for a test opening — only while nothing is running and the tab is in view.
  useEffect(() => {
    if (task || missing || !data) return;
    const tick = () => {
      if (document.visibilityState !== 'visible') return;
      api<ModuleData>(`/api/training/modules/${moduleId}`)
        .then(apply)
        .catch((err: unknown) => {
          if (err instanceof ApiError && err.status === 404) setMissing(true);
          if (err instanceof ApiError && err.status === 401) router.replace('/training');
        });
    };
    const id = window.setInterval(tick, WATCH_MS);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [task, missing, data, moduleId, apply, router]);

  const tests = data?.module.tests ?? [];
  const openTest: TestSummary | undefined = tests.find((t) => t.id === data?.module.openTestId && t.state === 'open');
  const briefId = selected ?? openTest?.id ?? null;
  const briefTest = briefId ? tests.find((t) => t.id === briefId) : undefined;
  const briefDef = briefId ? getTest(moduleId, briefId) : null;
  const briefing = briefTest?.state === 'open' && briefDef ? briefDef : null;
  const explainerShown = explainerOpen ?? !openTest;
  // What happens next, once nothing is running — said once, under the result when there is one.
  const nextLine = briefing
    ? `${briefing.id} is open. Its briefing is below.`
    : !openTest && !tests.some((t) => t.state === 'in-progress')
      ? tests.some((t) => t.state === 'open' || t.state === 'locked')
        ? 'No test is open yet. Keep this page open and the next one will appear here when the team opens it.'
        : 'That is everything for now. The team will be in touch.'
      : null;
  // The one place this page can still reach a candidate who is working in another window.
  useTabTitle(openTest && !task ? `${openTest.id} is open · Bluu Rock Training` : null);

  /** Grabs a still from the share and proves it reaches Storage — the check Start requires. */
  const runCheck = useCallback(
    async (stream: MediaStream, testId: string): Promise<boolean> => {
      setCheck((c) => ({ ...(c.stream === stream ? c : { ...NO_CHECK, stream }), state: 'uploading', error: '' }));
      const url = `${testBase(moduleId, testId)}/screen-check`;
      try {
        const frame = await grabCheckFrame(stream);
        const { checkId, uploadUrl } = await api<{ checkId: string; uploadUrl: string }>(url, {
          method: 'POST',
          body: { action: 'sign' },
        });
        let put: Response;
        try {
          put = await fetch(uploadUrl, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: frame });
        } catch {
          throw new ApiError('The screen check did not reach us. Check your connection and try again.', 0);
        }
        if (!put.ok) throw new ApiError('The screen check did not reach us. Try again.', put.status);
        await api(url, { method: 'POST', body: { action: 'confirm', checkId } });
        const atMs = now();
        setCheck((c) => (c.stream === stream ? { ...c, state: 'passed', atMs } : c));
        return true;
      } catch (err) {
        const message = err instanceof ApiError ? err.message : 'The screen check failed. Try again.';
        setCheck((c) => (c.stream === stream ? { ...c, state: 'failed', error: message } : c));
        return false;
      }
    },
    [moduleId, now],
  );

  // The recorder runs while a recorded attempt is open AND the screen is shared.
  // A re-share after "Stop sharing" (or a refresh) is a new stream, so a new recorder.
  const recordBase = task?.attempt?.recording ? testBase(moduleId, task.test.id) : null;
  useEffect(() => {
    if (!recordBase || !share.stream) return;
    const format = pickRecordingType();
    if (!format) return;
    const rec = new ScreenRecorder(
      share.stream,
      format,
      () =>
        api<RecordingSlots>(`${recordBase}/recording`, { method: 'POST', body: { contentType: format.contentType } }).then(
          (r) => r.slots,
        ),
      setRecordingFailing,
    );
    recorder.current = rec;
    rec.start();
    return () => {
      if (recorder.current === rec) recorder.current = null;
      void rec.stop(UPLOAD_GRACE_MS - 5_000);
    };
  }, [recordBase, share.stream]);

  /**
   * Leaves the room: flush the last recording segment (its URL lives until the grace runs out), then
   * end THAT share — not one started for the next test while the flush was running.
   */
  const endRoom = useCallback(() => {
    const rec = recorder.current;
    const recorded = share.stream;
    recorder.current = null;
    if (rec) setFlushing(true);
    void (rec ? rec.stop(UPLOAD_GRACE_MS - 5_000) : Promise.resolve()).then(() => {
      share.release(recorded);
      setFlushing(false);
    });
    setRecordingFailing(false);
    setTask(null);
  }, [share]);

  // Switched off mid-test: end the room calmly and say so — the work already uploaded is kept.
  // The team ended just this test: close the room, and the module page stays usable.
  const onStopped = useEffectEvent((e: Event) => {
    if ((e as CustomEvent<StoppedDetail>).detail?.code === 'attempt-ended') {
      const t = task && getTest(moduleId, task.test.id);
      if (t) {
        const next: Ended = { title: t.title, kind: 'ended', filled: 0, total: 0, unsaved: false };
        setEnded(next);
        setAnnounce(`The team has ended ${t.title} for you. Everything you uploaded is kept.`);
      }
      setExplainerOpen(false);
      endRoom();
      setSelected(null);
      reload();
      return;
    }
    endRoom();
    setStopped(true);
    setMissing(true);
  });
  useEffect(() => {
    window.addEventListener(TRAINING_STOPPED, onStopped);
    return () => window.removeEventListener(TRAINING_STOPPED, onStopped);
  }, []);

  // The room replaces the briefing in the same document, so the briefing's scroll position would carry
  // over and the room would open halfway down. Entering or leaving a room always starts at the top.
  const roomId = task?.test.id ?? null;
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [roomId]);

  const own = share.stream && check.stream === share.stream ? check : NO_CHECK;
  const screenReady = own.state === 'passed' && own.confirmed;

  // What is stopping Start, in order — a disabled button that does not say why is a dead end.
  const startHint = !share.stream
    ? 'Start unlocks after you share your whole screen.'
    : own.state === 'failed'
      ? 'Start unlocks once the screen check passes. Try the check again above.'
      : own.state !== 'passed'
        ? 'Start unlocks once the screen check finishes.'
        : !own.confirmed
          ? 'One more step: tick the box above to confirm the preview shows your whole screen.'
          : '';

  // The room unmounts with the focused element in it: put focus on the result, so a keyboard or screen-reader user lands on it.
  useEffect(() => {
    if (ended) endRef.current?.focus({ preventScroll: true });
  }, [ended]);

  async function start() {
    if (!briefing || starting) return;
    if (!screenReady || !share.stream) {
      // The share ended while the dialog was open: back to the screen check.
      setConfirmStart(false);
      return;
    }
    setStarting(true);
    setStartError('');
    try {
      // The server honours a check for a few minutes; one that has aged is redone first.
      if (now() - own.atMs > SCREEN_CHECK_REFRESH_MS && !(await runCheck(share.stream, briefing.id))) {
        setConfirmStart(false);
        return;
      }
      const started = await api<TestResponse>(`${testBase(moduleId, briefing.id)}/start`, { method: 'POST' });
      sync(started.nowMs);
      setEnded(null);
      setConfirmStart(false);
      setTask(started);
    } catch (err) {
      setConfirmStart(false);
      setStartError(err instanceof ApiError ? err.message : 'Could not start. Try again.');
      reload();
    } finally {
      setStarting(false);
    }
  }

  const handleEnded = useCallback(
    (kind: 'time' | 'finished', filled: number, unsaved = false) => {
      const t = task && getTest(moduleId, task.test.id);
      // Out of time: tell the server so the task record is written to Drive now, not at the daily sweep.
      if (t && kind === 'time') void api(`${testBase(moduleId, t.id)}/finish`, { method: 'POST' }).catch(() => {});
      if (t) {
        const next: Ended = { title: t.title, kind, filled, total: t.slots.length, unsaved };
        setEnded(next);
        // The room unmounts with its own live regions; this one outlives it, so the result is actually announced.
        setAnnounce(`${kind === 'time' ? "Time's up. " : ''}${t.title}: ${endedSummary(next)}`);
      }
      // The explainer has done its job; the result and what comes next must not sit under a wall of rules.
      setExplainerOpen(false);
      endRoom();
      setSelected(null);
      reload();
    },
    [task, moduleId, reload, endRoom],
  );

  // One polite live region for the whole page, kept above every branch so it survives the room coming and going.
  const live = (
    <div className="sr-only" role="status" aria-live="polite">
      {announce}
    </div>
  );

  // ─── The focus room ────────────────────────────────────────────────────────
  if (task?.attempt) {
    const t = getTest(moduleId, task.test.id);
    if (t) {
      return (
        <>
          {live}
          <Shell
            width="wide"
            aside={data ? <SignedInAside name={data.name} email={data.email} signOut={false} /> : null}
          >
            {t.kind === 'sequence' ? (
              <SequenceRoom initial={task} moduleId={moduleId} test={t} now={now} onEnded={handleEnded} share={share} recordingFailing={recordingFailing} />
            ) : (
              <EditRoom
                initial={task}
                moduleId={moduleId}
                test={t}
                explainer={def.explainer}
                now={now}
                onEnded={handleEnded}
                share={share}
                recordingFailing={recordingFailing}
              />
            )}
          </Shell>
        </>
      );
    }
  }

  const back = (
    <Link href="/training/home?list=1" prefetch={false} className={`${buttonVariants({ variant: 'ghost', size: 'sm' })} -ml-2 self-start`}>
      <ArrowLeft aria-hidden />
      Your training
    </Link>
  );

  if (missing) {
    return (
      <>
        {live}
        <Shell>
          <div className="flex flex-col gap-3 pt-10">
            {back}
            <h1 className="text-2xl font-semibold text-balance sm:text-3xl">
              {stopped ? 'Training has been ended by the team' : `${def.title} isn’t open to you right now`}
            </h1>
            <p role={stopped ? 'status' : undefined} className="text-base text-muted">
              {stopped
                ? 'Your uploaded work is kept. The team will be in touch.'
                : 'Either it is not running, or the address you are signed in with is not on it. If you were told a test is running, sign out and sign in again with the email address the team added.'}
            </p>
          </div>
        </Shell>
      </>
    );
  }

  return (
    <>
      {live}
      <Shell aside={data ? <SignedInAside name={data.name} email={data.email} /> : null}>
        {error ? (
          <div className="pt-16"><LoadError message={error} onRetry={reload} /></div>
        ) : !data ? (
          <div className="flex flex-col gap-4 pt-20" aria-busy="true">
            <span className="sr-only" role="status">Loading…</span>
            <Skeleton className="h-9 w-64 rounded-xl" />
            <Skeleton className="mt-2 h-14 rounded-3xl" />
            {Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-18 rounded-3xl" />)}
          </div>
        ) : (
          <div className="flex flex-col pt-8 pb-24 sm:pt-10">
            {back}
            <h1 className="mt-3 text-2xl font-semibold text-balance sm:text-3xl">{def.title}</h1>

            {ended && (
              <Card
                ref={endRef}
                role="region"
                tabIndex={-1}
                aria-labelledby="ended-heading"
                className="mt-6 gap-2 p-5 text-base outline-none sm:p-6"
              >
                <h2 id="ended-heading" className="text-lg font-semibold">
                  {ended.kind === 'time'
                    ? `Time's up on ${ended.title}`
                    : ended.kind === 'ended'
                      ? `The team has ended ${ended.title}`
                      : `You finished ${ended.title}`}
                </h2>
                <p>{endedSummary(ended)}</p>
                {flushing && (
                  <p className="flex items-center gap-2 text-sm text-muted">
                    <Spinner className="activity-spinner shrink-0" size="sm" />
                    Your screen recording is still uploading. Keep this tab open for a few seconds.
                  </p>
                )}
                {nextLine && <p>{nextLine}</p>}
              </Card>
            )}

            <Card className="mt-6 gap-0 p-0">
              <Disclosure isExpanded={explainerShown} onExpandedChange={setExplainerOpen}>
                <Disclosure.Heading level={2}>
                  <Disclosure.Trigger className="flex min-h-14 w-full items-center justify-between gap-3 rounded-3xl px-5 text-left text-base font-semibold">
                    <span>Explainer <span className="ml-1 font-normal text-muted">· the rules for every test</span></span>
                    <Disclosure.Indicator />
                  </Disclosure.Trigger>
                </Disclosure.Heading>
                <Disclosure.Content>
                  <Disclosure.Body className="px-3 pt-0 pb-3">
                    <ExplainerView sections={def.explainer} />
                  </Disclosure.Body>
                </Disclosure.Content>
              </Disclosure>
            </Card>

            <ol className="mt-8 flex flex-col gap-2" aria-label="Tests">
              {tests.map((t) => (
                <TestRow
                  key={t.id}
                  test={t}
                  selected={briefId === t.id}
                  now={now}
                  onBrief={() => {
                    setSelected(t.id);
                    setStartError('');
                    // The briefing is on the same page, further down: take them to it.
                    window.requestAnimationFrame(() => {
                      const heading = document.getElementById('briefing-heading');
                      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                      heading?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
                      heading?.focus({ preventScroll: true });
                    });
                  }}
                  onReturn={() =>
                    api<TestResponse>(testBase(moduleId, t.id))
                      .then((r) => {
                        sync(r.nowMs);
                        setTask(r);
                      })
                      .catch(() => reload())
                  }
                />
              ))}
            </ol>

            {briefing ? (
              <Briefing
                test={briefing}
                error={startError}
                onStart={() => setConfirmStart(true)}
                screen={
                  <ScreenCheck
                    share={share}
                    // A new share is checked straight away.
                    onShare={async () => {
                      const stream = await share.request();
                      if (stream) void runCheck(stream, briefing.id);
                    }}
                    check={own}
                    onRetryCheck={() => share.stream && void runCheck(share.stream, briefing.id)}
                    confirmed={own.confirmed}
                    onConfirmed={(confirmed) => setCheck((c) => (c === own ? { ...c, confirmed } : c))}
                  />
                }
                canStart={screenReady}
                startHint={startHint}
                supported={share.supported}
              />
            ) : nextLine && !ended ? (
              <Card className="mt-10 px-5 text-base">{nextLine}</Card>
            ) : null}
          </div>
        )}

        <ConfirmDialog
          open={confirmStart}
          status="accent"
          title={`Start ${briefing ? `${briefing.id} · ${briefing.title}` : ''}?`}
          body={`Your ${briefing ? minutesOf(briefing.durationMs) : ''} minutes begin the moment you confirm. You cannot pause or restart. Your entire screen is recorded until the test ends.`}
          cancelLabel="Not yet"
          confirmLabel="Start now"
          confirmVariant="primary"
          pending={starting}
          onCancel={() => setConfirmStart(false)}
          onConfirm={() => void start()}
        />
      </Shell>
    </>
  );
}
