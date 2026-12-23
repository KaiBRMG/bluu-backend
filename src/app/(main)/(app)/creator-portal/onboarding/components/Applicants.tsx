'use client';

import { useMemo, useRef, useState } from 'react';
import { formatDistanceToNowStrict } from 'date-fns';
import { Check, Copy, MailPlus, MessageCircle, Send, SearchX, UserRoundCheck } from 'lucide-react';
import { Button, Link, ProgressBar, SearchField, Skeleton, buttonVariants, toast } from '@heroui/react';
import { Segmented } from '@/components/filters/Segmented';
import { LoadError } from '@/components/states/LoadError';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { PlainTable } from '@/components/tables/PlainTable';
import { useCopied } from '@/hooks/useCopied';
import { useSlashFocus } from '@/hooks/useSlashFocus';
import { onboardingStage, stripAt, telegramUrl, whatsappUrl, type OnboardingStage } from '@/lib/creatorOnboarding';
import type { OnboardingSummary } from '@/types/creatorOnboarding';
import { StageChip, countedOptions } from './onboardingUi';

export type StageFilter = OnboardingStage | 'all';

/** Completed first: those are the people ready to be messaged. */
export const STAGE_FILTERS: { value: StageFilter; label: string }[] = [
  { value: 'completed', label: 'Completed' },
  { value: 'started', label: 'In progress' },
  { value: 'stalled', label: 'Stalled' },
  { value: 'invited', label: 'Not opened' },
  { value: 'all', label: 'All' },
];

const EMPTY: Record<StageFilter, { title: string; description?: string }> = {
  completed: { title: 'Nobody has finished yet', description: 'Finished forms land here, with the Telegram handle to message.' },
  started: { title: 'Nobody is part-way through' },
  stalled: { title: 'No stalled forms', description: 'Everyone who started has been active in the last few days.' },
  invited: { title: 'Everyone invited has opened their link' },
  all: { title: 'No links sent yet', description: 'Approve an application in Model Submissions to send the first.' },
};

type Applicant = OnboardingSummary & { stage: OnboardingStage };

const shortDate = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const ago = (iso: string | null) => (iso ? formatDistanceToNowStrict(new Date(iso), { addSuffix: true }) : 'never');

/** Everyone emailed an onboarding link, by stage, with the one action each stage calls for. */
export function Applicants({ onboardings, error, onRetry, now, filter, onFilterChange, query, onQueryChange, onOpen, onResend }: {
  /** `null` until loaded. */
  onboardings: OnboardingSummary[] | null;
  error: string | null;
  onRetry: () => void;
  /** One clock, so every row is judged against the same moment. */
  now: number;
  filter: StageFilter;
  onFilterChange: (next: StageFilter) => void;
  query: string;
  onQueryChange: (next: string) => void;
  onOpen: (id: string) => void;
  onResend: (id: string) => Promise<void>;
}) {
  const searchRef = useRef<HTMLInputElement>(null);
  useSlashFocus(searchRef);

  const staged = useMemo<Applicant[]>(
    () => (onboardings ?? []).map(o => ({ ...o, stage: onboardingStage(o.status, o.lastActivityAt ?? o.openedAt, now) })),
    [onboardings, now],
  );
  const counts = useMemo(() => {
    const c: Record<StageFilter, number> = { completed: 0, started: 0, stalled: 0, invited: 0, all: staged.length };
    for (const o of staged) c[o.stage] += 1;
    return c;
  }, [staged]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^@/, '');
    // Newest finish first for the completed; most recent activity for the rest.
    const at = (o: Applicant) => Date.parse(o.completedAt ?? o.lastActivityAt ?? o.invitedAt ?? '') || 0;
    return staged
      .filter(o => filter === 'all' || o.stage === filter)
      .filter(o => !q || [o.name, o.stageName, o.telegram, o.email].some(text => text.toLowerCase().includes(q)))
      .sort((a, b) => at(b) - at(a));
  }, [staged, filter, query]);

  let body;
  if (onboardings === null) {
    body = <Skeleton className="h-96 w-full rounded-3xl" aria-label="Loading applicants" />;
  } else if (error) {
    body = <LoadError message={error} onRetry={onRetry} />;
  } else if (visible.length === 0) {
    body = query.trim() ? (
      <PageEmptyState
        icon={SearchX}
        title="No applicants match"
        description={filter === 'all' ? 'Your search is hiding everyone.' : 'Your search looks only at the stage chosen above.'}
        action={<Button variant="secondary" onPress={() => { onQueryChange(''); onFilterChange('completed'); }}>Clear filters</Button>}
      />
    ) : <PageEmptyState icon={UserRoundCheck} {...EMPTY[filter]} />;
  } else {
    body = (
      <PlainTable aria-label="Applicants" className="[&_.chip]:whitespace-nowrap [&_table]:min-w-2xl">
        <thead className="table__header">
          <tr>
            <th scope="col" className="table__column">Applicant</th>
            <th scope="col" className="table__column">Stage</th>
            <th scope="col" className="table__column">Link</th>
            <th scope="col" className="table__column"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody className="table__body">
          {visible.map(o => <ApplicantRow key={o.id} applicant={o} onOpen={() => onOpen(o.id)} onResend={() => onResend(o.id)} />)}
        </tbody>
      </PlainTable>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented aria-label="Stage" value={filter} options={countedOptions(STAGE_FILTERS, onboardings && !error ? counts : null)} onChange={onFilterChange} />
        <SearchField aria-label="Search applicants by name, handle or email" value={query} onChange={onQueryChange} className="w-64">
          <SearchField.Group>
            <SearchField.SearchIcon />
            <SearchField.Input ref={searchRef} placeholder="Search applicants" />
            <SearchField.ClearButton />
          </SearchField.Group>
        </SearchField>
      </div>
      {body}
    </div>
  );
}

function ApplicantRow({ applicant: o, onOpen, onResend }: {
  applicant: Applicant;
  onOpen: () => void;
  onResend: () => Promise<void>;
}) {
  const [sending, setSending] = useState(false);
  const percent = o.requiredTotal ? Math.round((o.requiredAnswered / o.requiredTotal) * 100) : 0;
  const partWay = o.stage === 'started' || o.stage === 'stalled';

  const when = {
    completed: o.completedAt && `Finished ${shortDate(o.completedAt)}`,
    started: `Active ${ago(o.lastActivityAt)}`,
    stalled: `Last active ${ago(o.lastActivityAt ?? o.openedAt)}`,
    invited: 'Link not opened',
  }[o.stage];

  return (
    <tr className="table__row">
      <th scope="row" className="table__cell text-left font-normal">
        <Link onPress={onOpen} className="font-medium text-foreground">{o.name}</Link>
        <span className="block text-xs text-muted">
          {[o.stageName && `“${o.stageName}”`, o.track === 'of' ? 'Has OnlyFans' : 'New to OnlyFans'].filter(Boolean).join(' · ')}
        </span>
      </th>
      <td className="table__cell">
        <div className="flex flex-col items-start gap-1.5">
          <StageChip stage={o.stage} />
          {partWay && (
            <ProgressBar
              aria-label={`${o.name}’s form`} value={percent} size="sm"
              color={o.stage === 'stalled' ? 'warning' : 'accent'} className="w-32"
            >
              <ProgressBar.Track><ProgressBar.Fill /></ProgressBar.Track>
            </ProgressBar>
          )}
          <span className="text-xs tabular-nums text-muted">{partWay && `${percent}% · `}{when}</span>
        </div>
      </td>
      <td className="table__cell whitespace-nowrap text-xs tabular-nums text-muted">
        {o.invitedAt && <span className="block">Sent {ago(o.invitedAt)}</span>}
        {o.inviteCount > 1 && <span className="block">{o.inviteCount} times</span>}
        {o.invitedByName && <span className="block">by {o.invitedByName}</span>}
      </td>
      <td className="table__cell">
        <div className="flex items-center justify-end gap-1">
          {o.stage === 'completed' ? <ContactActions applicant={o} /> : (
            <Button
              size="sm" variant="secondary" isPending={sending}
              onPress={() => { setSending(true); void onResend().finally(() => setSending(false)); }}
            >
              <MailPlus className="size-4" aria-hidden /> Send new link
            </Button>
          )}
        </div>
      </td>
    </tr>
  );
}

/** Telegram is how the team talks to creators; WhatsApp only when there is no handle. */
function ContactActions({ applicant: o }: { applicant: Applicant }) {
  const [copied, copy] = useCopied();
  const handle = stripAt(o.telegram);

  if (!handle) {
    return o.whatsapp ? (
      <a href={whatsappUrl(o.whatsapp)} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: 'secondary', size: 'sm' })}>
        <MessageCircle className="size-4" aria-hidden /> WhatsApp
      </a>
    ) : null;
  }
  return (
    <>
      {/* The desktop app hands a new window to the system browser, which opens Telegram. */}
      <a href={telegramUrl(handle)} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: 'secondary', size: 'sm' })}>
        <Send className="size-4" aria-hidden /> Message <span className="max-xl:sr-only">@{handle}</span>
      </a>
      <Button
        isIconOnly size="sm" variant="ghost" aria-label={copied ? 'Handle copied' : `Copy @${handle}`}
        onPress={async () => { if (!(await copy(`@${handle}`))) toast.danger('Could not copy the handle'); }}
      >
        {copied ? <Check className="size-4 text-success" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      </Button>
    </>
  );
}
