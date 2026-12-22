'use client';

import { usePageTitle } from '@/components/frame/PageTitleContext';
import { useState } from 'react';
import Link from 'next/link';
import { Alert, Button, ProgressBar, Skeleton, Switch, Tabs, toast } from '@heroui/react';
import { ArrowLeft, Copy, Check } from 'lucide-react';
import { ConfirmDialog } from '@/components/states/ConfirmDialog';
import { LoadError } from '@/components/states/LoadError';
import { useCopied } from '@/hooks/useCopied';
import { useTrainingModule } from '@/hooks/useTrainingAdmin';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import { PUBLIC_APP_ORIGIN } from '@/lib/publicOrigin';
import { getTest, TRAINING_MODULES, type TrainingModuleId } from '@/lib/training/modules';
import type { AdminParticipant } from '@/lib/training/types';
import AddPeopleDialog from './AddPeopleDialog';
import CandidateSheet from './CandidateSheet';
import RefreshButton from './RefreshButton';
import RemovedList from './RemovedList';
import Roster from './Roster';
import TestsStrip from './TestsStrip';

const TRAINING_URL = `${PUBLIC_APP_ORIGIN}/training`;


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

  const [copied, copy] = useCopied();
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
      className="mb-3 inline-flex items-center gap-1.5 text-xs text-muted hover:text-foreground focus-visible:text-foreground"
    >
      <ArrowLeft className="size-3.5" />
      Training
    </Link>
  );

  if (error && !detail) {
    return (
      <div className="max-w-6xl">
        {header}
        <LoadError message={error} onRetry={refetch} />
      </div>
    );
  }
  if (!detail) {
    return (
      <div className="max-w-6xl" aria-hidden>
        {header}
        <Skeleton className="mb-6 h-14 w-72 rounded-xl" />
        <Skeleton className="mb-6 h-72 w-full rounded-3xl" />
        <Skeleton className="h-56 w-full rounded-3xl" />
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
      toast.danger(err instanceof Error ? err.message : 'Could not change the switch');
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
      toast.danger(err instanceof Error ? err.message : 'Could not change the switch');
    } finally {
      setSwitchingAll(false);
    }
  }

  async function confirmed(action: () => Promise<unknown>, ok: string, fail: string, close: () => void) {
    setBusy(true);
    try {
      await action();
      toast.success(ok);
      close();
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : fail);
    } finally {
      setBusy(false);
    }
  }

  const switchLabel = (on: boolean) => <span aria-hidden>{on ? 'On' : 'Off'}</span>;
  const who = (p: AdminParticipant | undefined) => p?.name ?? p?.email;

  return (
    <>
      <div className="max-w-6xl">
        {header}
        <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <p className="text-sm text-muted tabular-nums">
            {isOn ? 'On — approved candidates can sign in.' : 'Off — nobody can sign in.'} · {live.length}{' '}
            {live.length === 1 ? 'person' : 'people'}
            {allTestsOpen ? ' · all tests are open' : detail.module.openTestId ? ` · ${detail.module.openTestId} is open` : ''}
          </p>
          <div className="flex shrink-0 flex-wrap items-center gap-4">
            <RefreshButton onClick={refresh} refreshing={refreshing} />
            <Button
              variant="secondary"
              size="sm"
              onPress={async () => {
                if (await copy(TRAINING_URL)) toast.success('Training link copied');
                else toast.danger('Could not copy. The link is ' + TRAINING_URL);
              }}
            >
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
              Copy link
            </Button>
            <div className="flex items-center gap-3 text-sm font-medium">
              {switchLabel(isOn)}
              <Switch
                isSelected={isOn}
                isReadOnly={switching}
                aria-label={`${mod.title} module`}
                onChange={(next) => (next ? void toggle(true) : setConfirmOff(true))}
              >
                <Switch.Content>
                  <Switch.Control>
                    <Switch.Thumb />
                  </Switch.Control>
                </Switch.Content>
              </Switch>
            </div>
          </div>
        </div>

        <section aria-labelledby="open-all-heading" className="mb-6 rounded-3xl bg-surface p-5">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h2 id="open-all-heading" className="text-base font-semibold">
                Open all tests
              </h2>
              <p className="mt-1 text-sm text-muted">
                {!isOn
                  ? `Switch ${mod.title} on first.`
                  : 'Every test is open to candidates who haven’t started it. Tests someone has already submitted stay submitted. Turning it off leaves running clocks to finish.'}
              </p>
            </div>
            <div className="mt-0.5 flex shrink-0 items-center gap-3 text-sm font-medium">
              {switchLabel(allTestsOpen)}
              <Switch
                isSelected={allTestsOpen}
                isDisabled={!isOn}
                isReadOnly={switchingAll}
                aria-labelledby="open-all-heading"
                onChange={(next) => (next ? setConfirmAllOpen(true) : void toggleAll(false))}
              >
                <Switch.Content>
                  <Switch.Control>
                    <Switch.Thumb />
                  </Switch.Control>
                </Switch.Content>
              </Switch>
            </div>
          </div>
        </section>

        {error && (
          <Alert status="warning" role="alert" className="mb-6">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Description>Couldn’t refresh, so this is the last read. {error}</Alert.Description>
            </Alert.Content>
            <Button variant="secondary" size="sm" onPress={refetch}>
              Try again
            </Button>
          </Alert>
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
            <Alert status="warning" className="mb-3">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Title>Candidates can’t sign in yet</Alert.Title>
                <Alert.Description>
                  People added here get no invitation email and can’t sign in until this module is live. Switch {mod.title} on
                  when you are ready for them to start.
                </Alert.Description>
              </Alert.Content>
            </Alert>
          )}
          <Tabs selectedKey={peopleView} onSelectionChange={(v) => setPeopleView(v as 'active' | 'removed')}>
            <Tabs.ListContainer className="w-fit">
              <Tabs.List aria-label="People">
                <Tabs.Tab id="active" className="gap-1.5">
                  Candidates <span className="text-muted tabular-nums">{live.length}</span>
                  <Tabs.Indicator />
                </Tabs.Tab>
                <Tabs.Tab id="removed" className="gap-1.5">
                  Removed <span className="text-muted tabular-nums">{removedPeople.length}</span>
                  <Tabs.Indicator />
                </Tabs.Tab>
              </Tabs.List>
            </Tabs.ListContainer>
            <Tabs.Panel id="active" className="px-0 pt-3">
              {live.length === 0 ? (
                <p className="text-sm text-muted">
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
            </Tabs.Panel>
            <Tabs.Panel id="removed" className="px-0 pt-3">
              <RemovedList
                people={removedPeople}
                timezone={timezone}
                onView={(p) => setViewing(p.emailHash)}
                onRestore={async (person) => {
                  try {
                    await addPeople(person.email);
                    toast.success(`${who(person)} restored`);
                  } catch (err) {
                    toast.danger(err instanceof Error ? err.message : 'Could not restore');
                  }
                }}
              />
            </Tabs.Panel>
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

      <ConfirmDialog
        open={confirmAllOpen}
        status="accent"
        confirmVariant="primary"
        title="Open all tests?"
        body={
          <>
            Everyone on {mod.title} can start any test they haven’t started yet, as soon as this finishes. Each test can be sat
            once. Every test’s files are copied from Drive first, which can take a minute.
            {openingAll && (
              <span className="mt-3 flex flex-col gap-1.5 text-xs" role="status" aria-live="polite">
                <span className="text-foreground tabular-nums">
                  {openingAll.total === 0 ? 'Reading Drive…' : `Copying ${openingAll.done} / ${openingAll.total} files`}
                </span>
                {openingAll.total > 0 && (
                  <ProgressBar size="sm" value={(openingAll.done / openingAll.total) * 100} aria-label="Files copied">
                    <ProgressBar.Track>
                      <ProgressBar.Fill />
                    </ProgressBar.Track>
                  </ProgressBar>
                )}
              </span>
            )}
          </>
        }
        cancelLabel="Cancel"
        confirmLabel={switchingAll ? 'Opening…' : 'Open all tests'}
        pending={switchingAll}
        onCancel={() => setConfirmAllOpen(false)}
        onConfirm={() => void toggleAll(true)}
      />

      <ConfirmDialog
        open={confirmOff}
        title={`Switch ${mod.title} off?`}
        body={`${
          running > 0
            ? `${running} ${running === 1 ? 'attempt is' : 'attempts are'} running and will end now. `
            : 'Nobody is mid-test. '
        }Nobody can sign in, and any open test is closed. Work already uploaded is kept, and uploads already on their way are saved.`}
        cancelLabel="Keep it on"
        confirmLabel="Switch off"
        pending={switching}
        onCancel={() => setConfirmOff(false)}
        onConfirm={() => void toggle(false)}
      />

      <ConfirmDialog
        open={!!reopening}
        status="accent"
        confirmVariant="primary"
        title={`Reopen for ${who(reopening?.person)}?`}
        body={
          reopening &&
          `${getTest(moduleId, reopening.testId)?.title} restarts on a fresh ${Math.round(
            (getTest(moduleId, reopening.testId)?.durationMs ?? 0) / 60_000,
          )} minutes. They keep what they have already uploaded. Use this when their machine crashed.`
        }
        cancelLabel="Cancel"
        confirmLabel="Reopen"
        pending={busy}
        onCancel={() => setReopening(null)}
        onConfirm={() =>
          reopening &&
          void confirmed(() => reopen(reopening.person.emailHash, reopening.testId), 'Reopened', 'Could not reopen', () => setReopening(null))
        }
      />

      <ConfirmDialog
        open={!!ending}
        title={`End ${ending && getTest(moduleId, ending.testId)?.id} for ${who(ending?.person)}?`}
        body="Their clock stops now and they can’t upload or answer any more. Everything they have already uploaded is kept, and their screen tells them the team ended it. You can reopen it for them later."
        cancelLabel="Keep it running"
        confirmLabel="End now"
        pending={busy}
        onCancel={() => setEnding(null)}
        onConfirm={() =>
          ending && void confirmed(() => endAttempt(ending.person.emailHash, ending.testId), 'Ended', 'Could not end it', () => setEnding(null))
        }
      />

      <ConfirmDialog
        open={!!removing}
        title={`Remove ${who(removing ?? undefined)}?`}
        body="They lose access straight away, even if they are signed in. Anything they already submitted is kept here, and you can restore them later."
        cancelLabel="Cancel"
        confirmLabel="Remove access"
        pending={busy}
        onCancel={() => setRemoving(null)}
        onConfirm={() =>
          removing && void confirmed(() => revoke(removing.emailHash), 'Access removed', 'Could not remove access', () => setRemoving(null))
        }
      />
    </>
  );
}
