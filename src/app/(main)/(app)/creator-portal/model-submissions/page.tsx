'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Inbox, SearchX } from 'lucide-react';
import { Button, Card, Link, SearchField, Skeleton } from '@heroui/react';
import { countedOptions, Segmented } from '@/components/filters/Segmented';
import { LoadError } from '@/components/states/LoadError';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { Pages } from '@/components/tables/Pages';
import { useModelSubmissions } from '@/hooks/useModelSubmissions';
import { useSlashFocus } from '@/hooks/useSlashFocus';
import { PUBLIC_APP_ORIGIN } from '@/lib/publicOrigin';
import { readUrlParams, writeUrlParams } from '@/lib/urlParams';
import type { ModelSubmissionSummary, SubmissionStatus } from '@/types/modelSubmission';
import { DecidedTable } from './components/DecidedTable';
import { InvitePromptCard } from './components/InvitePromptCard';
import { SubmissionCard } from './components/SubmissionCard';
import { SubmissionDrawer } from './components/SubmissionDrawer';

type Decision = 'all' | 'approved' | 'rejected';
const DECISIONS: { value: Decision; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
];
const PAGE_SIZE = 25;
const GRID = 'grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-4';

/**
 * Creator Portal → Model Submissions, a Queue then an Index (REDESIGN.md §4.8):
 * applications waiting for a decision, longest waiting first, with the ones
 * already decided below.
 */
export default function ModelSubmissionsAdminPage() {
  const { submissions, error, reload, setStatus, sendInvite } = useModelSubmissions();
  const [invite, setInvite] = useState<ModelSubmissionSummary | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [query, setQuery] = useState(() => readUrlParams().get('q') ?? '');
  const [decision, setDecision] = useState<Decision>(() => DECISIONS.find(d => d.value === readUrlParams().get('decision'))?.value ?? 'all');
  const [page, setPage] = useState(1);
  const searchRef = useRef<HTMLInputElement>(null);
  useSlashFocus(searchRef);

  useEffect(() => {
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    if (decision !== 'all') params.set('decision', decision);
    writeUrlParams(params);
  }, [query, decision]);

  const q = query.trim().toLowerCase();
  const { waiting, decided, counts } = useMemo(() => {
    const found = (submissions ?? []).filter(s => !q || [s.name, s.city, s.country].some(text => text.toLowerCase().includes(q)));
    const done = found.filter(s => s.status !== 'new');
    const approved = done.filter(s => s.status === 'approved').length;
    return {
      waiting: found.filter(s => s.status === 'new').sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
      decided: done
        .filter(s => decision === 'all' || s.status === decision)
        .sort((a, b) => (b.reviewedAt ?? b.createdAt).localeCompare(a.reviewedAt ?? a.createdAt)),
      counts: { all: done.length, approved, rejected: done.length - approved },
    };
  }, [submissions, q, decision]);

  const totalPages = Math.max(1, Math.ceil(decided.length / PAGE_SIZE));
  const shownPage = Math.min(page, totalPages);

  /** Approving someone not yet emailed raises the "send their link?" card. */
  const decide = (id: string, status: SubmissionStatus) => {
    void setStatus(id, status);
    const submission = submissions?.find(s => s.id === id);
    if (status === 'approved' && submission && !submission.onboardingInvitedAt) setInvite(submission);
    else if (invite?.id === id) setInvite(null);
  };

  let body;
  if (submissions === null) {
    body = error ? <LoadError message={error} onRetry={reload} /> : (
      <div className={GRID} aria-busy="true" aria-label="Loading applications">
        {[0, 1, 2, 3].map(i => <Skeleton key={i} className="aspect-[9/20] rounded-3xl" />)}
      </div>
    );
  } else if (submissions.length === 0) {
    body = <PageEmptyState icon={Inbox} title="No applications yet" description="They appear here as soon as someone submits the public form." />;
  } else if (q && waiting.length + counts.all === 0) {
    body = (
      <PageEmptyState
        icon={SearchX} title="No applications match" description="The search looks at names and locations."
        action={<Button variant="secondary" onPress={() => setQuery('')}>Clear search</Button>}
      />
    );
  } else {
    body = (
      <>
        <section aria-labelledby="waiting-heading" className="flex flex-col gap-4">
          <h2 id="waiting-heading" className="text-base font-semibold">
            To review <span className="font-normal tabular-nums text-muted">{waiting.length}</span>
          </h2>
          {waiting.length === 0 ? (
            <Card><Card.Content><p className="text-sm text-muted">{q ? 'Nobody waiting matches your search.' : 'Every application has been reviewed.'}</p></Card.Content></Card>
          ) : (
            <ul className={GRID}>
              {waiting.map(s => (
                <SubmissionCard key={s.id} submission={s} onOpen={() => setOpenId(s.id)} onSetStatus={status => decide(s.id, status)} />
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="decided-heading" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="decided-heading" className="text-base font-semibold">Decided</h2>
            <Segmented
              aria-label="Decision" size="sm" value={decision} options={countedOptions(DECISIONS, counts)}
              onChange={next => { setDecision(next); setPage(1); }}
            />
          </div>
          {decided.length === 0 ? (
            <Card><Card.Content><p className="text-sm text-muted">{q ? 'No decided application matches your search.' : 'Nothing here yet.'}</p></Card.Content></Card>
          ) : (
            <>
              <DecidedTable
                submissions={decided.slice((shownPage - 1) * PAGE_SIZE, shownPage * PAGE_SIZE)}
                onOpen={setOpenId} onUndo={id => decide(id, 'new')} onInvite={setInvite}
              />
              <Pages page={shownPage} totalPages={totalPages} onPageChange={setPage} />
            </>
          )}
        </section>
      </>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-muted">
          Applications from the{' '}
          {/* PUBLIC_APP_ORIGIN, never window.location.origin: an old shell runs on the legacy host. */}
          <Link href={`${PUBLIC_APP_ORIGIN}/model-submissions`} target="_blank" rel="noopener noreferrer" className="text-accent-soft-foreground">public form</Link>.
          Approving offers to email the applicant their onboarding link.
        </p>
        <SearchField aria-label="Search applications by name or location" value={query} onChange={next => { setQuery(next); setPage(1); }} className="w-64">
          <SearchField.Group>
            <SearchField.SearchIcon />
            <SearchField.Input ref={searchRef} placeholder="Search name or location" />
            <SearchField.ClearButton />
          </SearchField.Group>
        </SearchField>
      </div>
      {body}

      <SubmissionDrawer id={openId} onClose={() => setOpenId(null)} onSetStatus={decide} />
      {invite && (
        <InvitePromptCard
          key={invite.id} name={invite.name} resend={!!invite.onboardingInvitedAt}
          onDismiss={() => setInvite(null)}
          onSend={async () => { if (await sendInvite(invite.id)) setInvite(null); }}
        />
      )}
    </div>
  );
}
