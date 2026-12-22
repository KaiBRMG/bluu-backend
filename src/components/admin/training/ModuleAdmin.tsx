'use client';

import { usePageTitle } from '@/components/frame/PageTitleContext';
import { useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { ArrowLeft, Check, Copy, Loader2, TriangleAlert } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useTrainingModule } from '@/hooks/useTrainingAdmin';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import { PUBLIC_APP_ORIGIN } from '@/lib/publicOrigin';
import { SURFACE } from '@/lib/surfaces';
import { getTest, TRAINING_MODULES, type TrainingModuleId } from '@/lib/training/modules';
import type { AdminParticipant } from '@/lib/training/types';
import { cn } from '@/lib/utils';
import AddPeopleDialog from './AddPeopleDialog';
import CandidateSheet from './CandidateSheet';
import RefreshButton from './RefreshButton';
import RemovedList from './RemovedList';
import Roster from './Roster';
import TestsStrip from './TestsStrip';

const TRAINING_URL = `${PUBLIC_APP_ORIGIN}/training`;

/** Radix gives a tab panel `tabIndex={0}` and shadcn sets `outline-none`; the ring puts the focus landing back (WCAG 2.4.7). */
const TAB_PANEL = 'rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/45';

/**
 * One training module: the switch, the tests that open one at a time, and the
 * roster of everyone on it. Rendered inside the app frame and the page's
 * `<Suspense>` (the route param is read on the server — see the page).
 */
export default function ModuleAdmin({ moduleId }: { moduleId: TrainingModuleId }) {
  const { timezone } = useViewerTimezone();
  const mod = TRAINING_MODULES[moduleId];
  // The module's name is the page title (the frame's header).
  usePageTitle({ record: mod.title });
  const { detail, skewMs, error, preparing, openingAll, refreshing, refetch, refresh, setOn, setAllTestsOpen, check, openTest, closeTest, reopen, endAttempt, addPeople, revoke, retryMirror, loadSubmission } =
    useTrainingModule(moduleId);

  const [copied, setCopied] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  const [confirmOff, setConfirmOff] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [confirmAllOpen, setConfirmAllOpen] = useState(false);
  const [switchingAll, setSwitchingAll] = useState(false);
  const [removing, setRemoving] = useState<AdminParticipant | null>(null);
  const [reopening, setReopening] = useState<{ person: AdminParticipant; testId: string } | null>(null);
  const [ending, setEnding] = useState<{ person: AdminParticipant; testId: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [peopleView, setPeopleView] = useState<'active' | 'removed'>('active');

  const header = (
    <Link
      href="/admin-portal/training"
      prefetch={false}
      className="mb-3 inline-flex items-center gap-1.5 text-xs text-zinc-400 outline-none hover:text-zinc-200 focus-visible:text-white"
    >
      <ArrowLeft className="size-3.5" />
      Training
    </Link>
  );

  if (error && !detail) {
    return (
      <div className="max-w-6xl">
        {header}
        <div role="alert" className={cn('rounded-xl p-6', SURFACE)}>
          <p className="text-sm font-medium text-red-400">Couldn&apos;t load this module</p>
          <p className="mt-1 text-sm text-zinc-400">{error}</p>
          <Button variant="outline" size="sm" className="mt-4" onClick={refetch}>
            Try again
          </Button>
        </div>
      </div>
    );
  }
  if (!detail) {
    return (
      <div className="max-w-6xl" aria-hidden>
        {header}
        <Skeleton className="mb-6 h-14 w-72" />
        <Skeleton className="mb-6 h-72 w-full rounded-xl" />
        <Skeleton className="h-56 w-full rounded-xl" />
      </div>
    );
  }

  const live = detail.participants.filter((p) => p.revokedAtMs == null);
  const removedPeople = detail.participants.filter((p) => p.revokedAtMs != null);
  const running = live.filter((p) => Object.values(p.tests).some((c) => c.state === 'in-progress')).length;
  const viewingPerson = detail.participants.find((p) => p.emailHash === viewing) ?? null;
  const { isOn } = detail.module;

  async function toggle(next: boolean) {
    setSwitching(true);
    try {
      await setOn(next);
      toast.success(next ? `${mod.title} is on` : `${mod.title} is off`);
      setConfirmOff(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not change the switch');
    } finally {
      setSwitching(false);
    }
  }

  const { allTestsOpen } = detail.module;

  async function toggleAll(next: boolean) {
    setSwitchingAll(true);
    try {
      await setAllTestsOpen(next);
      toast.success(next ? 'All tests are open' : 'Back to one test at a time');
      setConfirmAllOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not change the switch');
    } finally {
      setSwitchingAll(false);
    }
  }

  return (
    <>
      <div className="max-w-6xl">
        {header}
        <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm text-zinc-400 tabular-nums">
              {isOn ? 'On — approved candidates can sign in.' : 'Off — nobody can sign in.'} · {live.length}{' '}
              {live.length === 1 ? 'person' : 'people'}
              {detail.module.allTestsOpen
                ? ' · all tests are open'
                : detail.module.openTestId
                  ? ` · ${detail.module.openTestId} is open`
                  : ''}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-4">
            <RefreshButton onClick={refresh} refreshing={refreshing} />
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(TRAINING_URL);
                  setCopied(true);
                  toast.success('Training link copied');
                  window.setTimeout(() => setCopied(false), 1600);
                } catch {
                  toast.error('Could not copy. The link is ' + TRAINING_URL);
                }
              }}
            >
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
              Copy link
            </Button>
            <label className="flex items-center gap-3 text-sm font-medium">
              <span aria-hidden>{isOn ? 'On' : 'Off'}</span>
              <Switch
                checked={isOn}
                disabled={switching}
                aria-label={`${mod.title} module`}
                onCheckedChange={(next) => (next ? void toggle(true) : setConfirmOff(true))}
              />
            </label>
          </div>
        </div>

        <section aria-labelledby="open-all-heading" className={cn('mb-6 rounded-xl p-5', SURFACE)}>
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h2 id="open-all-heading" className="text-base font-semibold">
                Open all tests
              </h2>
              <p className="mt-1 text-sm text-zinc-400">
                {!isOn
                  ? `Switch ${mod.title} on first.`
                  : 'Every test is open to candidates who haven’t started it. Tests someone has already submitted stay submitted. Turning it off leaves running clocks to finish.'}
              </p>
            </div>
            <label className="mt-0.5 flex shrink-0 items-center gap-3 text-sm font-medium">
              <span aria-hidden>{allTestsOpen ? 'On' : 'Off'}</span>
              <Switch
                checked={allTestsOpen}
                disabled={switchingAll || !isOn}
                aria-labelledby="open-all-heading"
                onCheckedChange={(next) => (next ? setConfirmAllOpen(true) : void toggleAll(false))}
              />
            </label>
          </div>
        </section>

        {error && (
          <div role="alert" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-orange-400/30 bg-orange-400/10 px-4 py-3 text-sm text-orange-200">
            <span className="flex items-center gap-2">
              <TriangleAlert className="size-4 shrink-0" aria-hidden />
              Couldn’t refresh, so this is the last read. {error}
            </span>
            <Button variant="outline" size="sm" onClick={refetch}>
              Try again
            </Button>
          </div>
        )}

        <TestsStrip detail={detail} preparing={preparing} timezone={timezone} onOpen={openTest} onClose={closeTest} onCheck={check} />

        <section aria-labelledby="people-heading">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 id="people-heading" className="text-lg font-semibold">
              People
            </h2>
            <AddPeopleDialog onAdd={addPeople} />
          </div>
          {!isOn && (
            <Alert className="mb-3 border-orange-400/30 bg-orange-400/10 text-orange-200">
              <TriangleAlert className="size-4" aria-hidden />
              <AlertTitle>Candidates can’t sign in yet</AlertTitle>
              <AlertDescription className="text-orange-200">
                People added here get no invitation email and can’t sign in until this module is live. Switch {mod.title} on when you are ready for them
                to start.
              </AlertDescription>
            </Alert>
          )}
          <Tabs value={peopleView} onValueChange={(v) => setPeopleView(v as 'active' | 'removed')}>
            <div className="overflow-x-auto border-b border-white/[0.07] pb-1.5">
              <TabsList variant="line">
                <TabsTrigger value="active">
                  Candidates <span className="tabular-nums text-zinc-400">{live.length}</span>
                </TabsTrigger>
                <TabsTrigger value="removed">
                  Removed <span className="tabular-nums text-zinc-400">{removedPeople.length}</span>
                </TabsTrigger>
              </TabsList>
            </div>
            <TabsContent value="active" className={cn('pt-3', TAB_PANEL)}>
              {live.length === 0 ? (
                <p className="text-sm text-zinc-400">
                  {removedPeople.length > 0
                    ? 'No one has access. Restore someone from Removed, or add people.'
                    : 'No one is on this module yet. Add the email addresses of the people you have approved.'}
                </p>
              ) : (
                <Roster
                  detail={detail}
                  people={live}
                  skewMs={skewMs}
                  onView={(p) => setViewing(p.emailHash)}
                  onReopen={(person, testId) => setReopening({ person, testId })}
                  onEnd={(person, testId) => setEnding({ person, testId })}
                  onRemove={setRemoving}
                />
              )}
            </TabsContent>
            <TabsContent value="removed" className={cn('pt-3', TAB_PANEL)}>
              <RemovedList
                people={removedPeople}
                timezone={timezone}
                onView={(p) => setViewing(p.emailHash)}
                onRestore={async (person) => {
                  try {
                    await addPeople(person.email);
                    toast.success(`${person.name ?? person.email} restored`);
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : 'Could not restore');
                  }
                }}
              />
            </TabsContent>
          </Tabs>
        </section>
      </div>

      <CandidateSheet
        moduleId={moduleId}
        person={viewingPerson}
        skewMs={skewMs}
        timezone={timezone}
        load={loadSubmission}
        onRetry={retryMirror}
        refreshing={refreshing}
        onRefresh={refresh}
        onClose={() => setViewing(null)}
      />

      <AlertDialog open={confirmAllOpen} onOpenChange={(open) => !switchingAll && setConfirmAllOpen(open)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Open all tests?</AlertDialogTitle>
            <AlertDialogDescription>
              Everyone on {mod.title} can start any test they haven’t started yet, as soon as this finishes. Each test can be
              sat once. Every test’s files are copied from Drive first, which can take a minute.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {openingAll && (
            <div className="flex flex-col gap-1.5 text-xs" role="status" aria-live="polite">
              <span className="text-zinc-200 tabular-nums">
                {openingAll.total === 0 ? 'Reading Drive…' : `Copying ${openingAll.done} / ${openingAll.total} files`}
              </span>
              {openingAll.total > 0 && (
                <Progress value={(openingAll.done / openingAll.total) * 100} className="h-1.5" aria-label="Files copied" />
              )}
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={switchingAll}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={switchingAll}
              onClick={(e) => {
                e.preventDefault();
                void toggleAll(true);
              }}
            >
              {switchingAll && <Loader2 className="activity-spinner size-4 animate-spin" />}
              {switchingAll ? 'Opening…' : 'Open all tests'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmOff} onOpenChange={(open) => !switching && setConfirmOff(open)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Switch {mod.title} off?</AlertDialogTitle>
            <AlertDialogDescription>
              {running > 0
                ? `${running} ${running === 1 ? 'attempt is' : 'attempts are'} running and will end now. `
                : 'Nobody is mid-test. '}
              Nobody can sign in, and any open test is closed. Work already uploaded is kept, and uploads already on their way
              are saved.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={switching}>Keep it on</AlertDialogCancel>
            <AlertDialogAction
              disabled={switching}
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={(e) => {
                e.preventDefault();
                void toggle(false);
              }}
            >
              {switching && <Loader2 className="activity-spinner size-4 animate-spin" />}
              Switch off
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!reopening} onOpenChange={(open) => !busy && !open && setReopening(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reopen for {reopening?.person.name ?? reopening?.person.email}?</AlertDialogTitle>
            <AlertDialogDescription>
              {reopening && getTest(moduleId, reopening.testId)?.title} restarts on a fresh{' '}
              {Math.round((getTest(moduleId, reopening?.testId ?? '')?.durationMs ?? 0) / 60_000)} minutes. They keep what they
              have already uploaded. Use this when their machine crashed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={async (e) => {
                e.preventDefault();
                if (!reopening) return;
                setBusy(true);
                try {
                  await reopen(reopening.person.emailHash, reopening.testId);
                  toast.success('Reopened');
                  setReopening(null);
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : 'Could not reopen');
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy && <Loader2 className="activity-spinner size-4 animate-spin" />}
              Reopen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!ending} onOpenChange={(open) => !busy && !open && setEnding(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              End {ending && getTest(moduleId, ending.testId)?.id} for {ending?.person.name ?? ending?.person.email}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Their clock stops now and they can’t upload or answer any more. Everything they have already uploaded is kept, and
              their screen tells them the team ended it. You can reopen it for them later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Keep it running</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={async (e) => {
                e.preventDefault();
                if (!ending) return;
                setBusy(true);
                try {
                  await endAttempt(ending.person.emailHash, ending.testId);
                  toast.success('Ended');
                  setEnding(null);
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : 'Could not end it');
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy && <Loader2 className="activity-spinner size-4 animate-spin" />}
              End now
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!removing} onOpenChange={(open) => !busy && !open && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {removing?.name ?? removing?.email}?</AlertDialogTitle>
            <AlertDialogDescription>
              They lose access straight away, even if they are signed in. Anything they already submitted is kept here, and you
              can restore them later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={async (e) => {
                e.preventDefault();
                if (!removing) return;
                setBusy(true);
                try {
                  await revoke(removing.emailHash);
                  toast.success('Access removed');
                  setRemoving(null);
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : 'Could not remove access');
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy && <Loader2 className="activity-spinner size-4 animate-spin" />}
              Remove access
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
