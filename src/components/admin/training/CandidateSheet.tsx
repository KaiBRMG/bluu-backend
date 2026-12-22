'use client';

import { useEffect, useState } from 'react';
import { Button, Drawer, Spinner, buttonVariants, toast } from '@heroui/react';
import { ChevronDown, Copy, ExternalLink, MonitorPlay, RefreshCw } from 'lucide-react';
import { UserAvatar } from '@/components/people/UserAvatar';
import { copyText } from '@/lib/copyText';
import { NO_DRAG } from '@/lib/drawerDrag';
import { TRAINING_MODULES, type TestDef, type TrainingModuleId } from '@/lib/training/modules';
import type { AdminAttemptCell, AdminParticipant, AdminSubmissionView } from '@/lib/training/types';
import { cn } from '@/lib/utils';
import { AdminStateBadge } from './AdminStateBadge';
import RecordingPlayer from './RecordingPlayer';
import RefreshButton from './RefreshButton';
import SubmissionSlots from './SubmissionSlots';
import { TimeLeft } from './TimeLeft';
import { formatDuration, formatWhen } from './zonedTime';

interface CandidateSheetProps {
  moduleId: TrainingModuleId;
  person: AdminParticipant | null;
  skewMs: number;
  timezone: string;
  load: (emailHash: string, testId: string) => Promise<AdminSubmissionView>;
  onRetry: (emailHash: string, testId: string) => Promise<number>;
  /** Re-reads the roster; the sheet re-reads the open work and recording with it. */
  onRefresh: () => void;
  refreshing: boolean;
  onClose: () => void;
}

/** The facts about an attempt that are not the work itself, as one line. */
function attemptFacts(c: AdminAttemptCell, timezone: string): string {
  const facts: string[] = [];
  if (c.startedAtMs) facts.push(`started ${formatWhen(c.startedAtMs, timezone)}`);
  if (c.startedAtMs && c.finishedAtMs) facts.push(`finished early after ${formatDuration(c.finishedAtMs - c.startedAtMs)}`);
  if (c.reopenedAtMs) facts.push(`reopened ${formatWhen(c.reopenedAtMs, timezone)}`);
  return facts.join(' · ');
}

/**
 * One candidate's work, test by test. A panel rather than a page, so the roster
 * stays on screen behind it (DESIGN.md: a peek, not a departure). A test's work
 * is read only when it is opened, and re-read while it is live, so a running
 * test shows its uploads and state as they land.
 */
export default function CandidateSheet({ moduleId, person, skewMs, timezone, load, onRetry, onRefresh, refreshing, onClose }: CandidateSheetProps) {
  // Bumped by Refresh: the open work and any recording player read again, even when nothing on the roster moved.
  const [nonce, setNonce] = useState(0);
  const display = person ? (person.name ?? person.email) : '';
  return (
    <Drawer>
      <Drawer.Backdrop isOpen={!!person} onOpenChange={(open) => !open && onClose()}>
        <Drawer.Content placement="right">
          <Drawer.Dialog {...NO_DRAG} className="w-full max-w-3xl">
            <Drawer.CloseTrigger />
            <Drawer.Header className="flex-row items-center gap-3 pr-12">
              {person && <UserAvatar name={display} className="size-11 shrink-0" />}
              <div className="min-w-0 flex-1">
                <Drawer.Heading className="truncate">{display}</Drawer.Heading>
                <p className="truncate text-sm text-muted">
                  {person?.name ? `${person.email} · ` : ''}
                  {person && !person.name ? 'Has not signed in yet' : TRAINING_MODULES[moduleId].title}
                </p>
              </div>
              {person && (
                <RefreshButton
                  className="shrink-0"
                  refreshing={refreshing}
                  onClick={() => {
                    setNonce((n) => n + 1);
                    onRefresh();
                  }}
                />
              )}
            </Drawer.Header>
            <Drawer.Body className="text-foreground">
              {person && (
                <Body key={person.emailHash} moduleId={moduleId} person={person} skewMs={skewMs} timezone={timezone} load={load} onRetry={onRetry} nonce={nonce} />
              )}
            </Drawer.Body>
          </Drawer.Dialog>
        </Drawer.Content>
      </Drawer.Backdrop>
    </Drawer>
  );
}

function Body({
  moduleId,
  person,
  skewMs,
  timezone,
  load,
  onRetry,
  nonce,
}: Pick<CandidateSheetProps, 'moduleId' | 'skewMs' | 'timezone' | 'load' | 'onRetry'> & { person: AdminParticipant; nonce: number }) {
  // One player at a time: each one polls while live, and a panel of them would all load video at once.
  const [watching, setWatching] = useState<string | null>(null);
  const tests = TRAINING_MODULES[moduleId].tests.filter((t) => person.tests[t.id]?.startedAtMs != null);

  if (tests.length === 0) {
    return <p className="text-sm text-muted">They have not started any test.</p>;
  }
  return (
    <div className="flex flex-col gap-4">
      {tests.map((t) => (
        <TestWork
          key={t.id}
          moduleId={moduleId}
          test={t}
          person={person}
          cell={person.tests[t.id]!}
          skewMs={skewMs}
          timezone={timezone}
          load={load}
          onRetry={onRetry}
          nonce={nonce}
          watching={watching === t.id}
          onWatch={() => setWatching((w) => (w === t.id ? null : t.id))}
        />
      ))}
    </div>
  );
}

function TestWork({
  moduleId,
  test,
  person,
  cell,
  skewMs,
  timezone,
  load,
  onRetry,
  nonce,
  watching,
  onWatch,
}: {
  moduleId: TrainingModuleId;
  test: TestDef;
  person: AdminParticipant;
  cell: AdminAttemptCell;
  skewMs: number;
  timezone: string;
  load: CandidateSheetProps['load'];
  onRetry: CandidateSheetProps['onRetry'];
  nonce: number;
  watching: boolean;
  onWatch: () => void;
}) {
  const [open, setOpen] = useState(cell.state === 'in-progress');
  const [sub, setSub] = useState<AdminSubmissionView | null>(null);
  const [error, setError] = useState('');
  const [retrying, setRetrying] = useState(false);
  const facts = attemptFacts(cell, timezone);

  // Read when opened and again whenever the roster says something moved (an upload, the mirror, the state).
  const stamp = `${cell.state}|${cell.slotsFilled}|${cell.mirror}`;
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    load(person.emailHash, test.id)
      .then((res) => {
        if (!cancelled) {
          setSub(res);
          setError('');
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load their work');
      });
    return () => {
      cancelled = true;
    };
  }, [open, stamp, nonce, load, person.emailHash, test.id]);

  return (
    <section className="rounded-2xl bg-surface-secondary p-4" aria-labelledby={`tw-${test.id}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={`tw-${test.id}`} className="text-sm font-semibold">
          {test.id} · {test.title}
        </h3>
        <AdminStateBadge state={cell.state} />
      </div>
      {(facts || (cell.state === 'in-progress' && cell.deadlineMs)) && (
        <p className="mt-1 text-xs text-muted tabular-nums">
          {facts}
          {cell.state === 'in-progress' && cell.deadlineMs && (
            <>
              {facts ? ' · ' : ''}
              <TimeLeft deadlineMs={cell.deadlineMs} skewMs={skewMs} /> left
              {cell.slotsTotal > 0 ? ` · ${cell.slotsFilled} of ${cell.slotsTotal} uploaded` : ''}
            </>
          )}
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" aria-pressed={watching} onPress={onWatch}>
          <MonitorPlay className="size-4" />
          {watching ? 'Hide recording' : cell.state === 'in-progress' ? 'Watch live' : 'Screen recording'}
        </Button>
        <Button variant="ghost" size="sm" aria-expanded={open} onPress={() => setOpen((o) => !o)}>
          <ChevronDown className={cn('size-4 transition-transform', open && 'rotate-180')} />
          {open ? 'Hide work' : 'View work'}
        </Button>
        {cell.mirror && cell.mirror !== 'synced' && (
          <Button
            variant="secondary"
            size="sm"
            isPending={retrying}
            onPress={async () => {
              setRetrying(true);
              try {
                await onRetry(person.emailHash, test.id);
                toast.success('Copied to Drive');
              } catch (err) {
                toast.danger(err instanceof Error ? err.message : 'Could not copy to Drive');
              } finally {
                setRetrying(false);
              }
            }}
          >
            <RefreshCw className="size-4" />
            Retry Drive copy
          </Button>
        )}
        {sub?.driveUrl && (
          <>
            <a href={sub.driveUrl} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
              <ExternalLink className="size-4" />
              Drive folder
            </a>
            <Button
              variant="ghost"
              size="sm"
              aria-label="Copy link to the Drive folder"
              onPress={() => {
                void copyText(sub.driveUrl!).then(ok => {
                  if (ok) toast.success('Drive link copied');
                  else toast.danger('Could not copy');
                });
              }}
            >
              <Copy className="size-4" />
              Copy link
            </Button>
          </>
        )}
      </div>

      {watching && (
        <div className="mt-3">
          <RecordingPlayer key={nonce} moduleId={moduleId} emailHash={person.emailHash} testId={test.id} timezone={timezone} testTitle={test.title} />
        </div>
      )}

      {open && (
        <div className="mt-4">
          {error && !sub ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : !sub ? (
            <p className="flex items-center gap-2 text-sm text-muted" role="status">
              <Spinner size="sm" /> Loading
            </p>
          ) : (
            <SubmissionSlots test={test} submission={sub} timezone={timezone} />
          )}
        </div>
      )}
    </section>
  );
}
