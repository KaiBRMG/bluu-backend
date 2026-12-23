'use client';

import { useMemo, useState } from 'react';
import { formatDistanceToNowStrict } from 'date-fns';
import { Inbox as InboxIcon, Reply } from 'lucide-react';
import { Button, Card, Chip, Link, Skeleton } from '@heroui/react';
import { Segmented } from '@/components/filters/Segmented';
import { LoadError } from '@/components/states/LoadError';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import type { InquiryOutcome, InquirySummary } from '@/types/creatorOnboarding';
import { countedOptions } from './onboardingUi';

/** What happened to each email: green is done, amber waits on a person, red failed, grey is inert. */
const OUTCOME: Record<InquiryOutcome, { label: string; color: 'success' | 'warning' | 'danger' | 'default' }> = {
  replied: { label: 'Replied', color: 'success' },
  held: { label: 'Held for you', color: 'warning' },
  'rate-limited': { label: 'Held, busy hour', color: 'warning' },
  failed: { label: 'Reply failed', color: 'danger' },
  spam: { label: 'Spam', color: 'default' },
  system: { label: 'Automated', color: 'default' },
  duplicate: { label: 'Already answered', color: 'default' },
};

/** Anything the app did not settle on its own. */
export function needsALook(q: InquirySummary): boolean {
  return !q.repliedAt && (q.outcome === 'held' || q.outcome === 'failed' || q.outcome === 'rate-limited');
}

export type InboxFilter = 'look' | 'replied' | 'filtered' | 'all';

export const INBOX_FILTERS: { value: InboxFilter; label: string; match: (q: InquirySummary) => boolean }[] = [
  { value: 'look', label: 'Needs a look', match: needsALook },
  { value: 'replied', label: 'Replied', match: q => q.outcome === 'replied' },
  { value: 'filtered', label: 'Filtered out', match: q => q.outcome === 'spam' || q.outcome === 'system' || q.outcome === 'duplicate' },
  { value: 'all', label: 'All', match: () => true },
];

const EMPTY: Record<InboxFilter, { title: string; description?: string }> = {
  look: { title: 'Nothing waiting', description: 'Every enquiry was either answered or filtered out.' },
  replied: { title: 'No replies sent yet' },
  filtered: { title: 'Nothing has been filtered out' },
  all: { title: 'No email has arrived yet', description: 'Every message to hello@bluurock.com shows here once it is forwarded to the app.' },
};

/**
 * Every email hello@bluurock.com received and what the rules filter did with it.
 * The filter only answers mail it is sure about, so the judgement calls come
 * back to a person here, each with its reasons: a filter nobody can see into is
 * one nobody can trust or tune.
 */
export function Inbox({ inquiries, error, onRetry, filter, onFilterChange, onReply }: {
  /** `null` until loaded. */
  inquiries: InquirySummary[] | null;
  error: string | null;
  onRetry: () => void;
  filter: InboxFilter;
  onFilterChange: (next: InboxFilter) => void;
  onReply: (id: string) => void;
}) {
  const counts = useMemo(
    () => Object.fromEntries(INBOX_FILTERS.map(f => [f.value, (inquiries ?? []).filter(f.match).length])) as Record<InboxFilter, number>,
    [inquiries],
  );
  const visible = useMemo(
    () => (inquiries ?? []).filter(INBOX_FILTERS.find(f => f.value === filter)!.match),
    [inquiries, filter],
  );

  return (
    <div className="flex flex-col gap-4">
      <Segmented aria-label="Show" value={filter} options={countedOptions(INBOX_FILTERS, inquiries && !(error && inquiries.length === 0) ? counts : null)} onChange={onFilterChange} />
      {error && <LoadError message={error} onRetry={onRetry} />}
      {inquiries === null ? (
        <Skeleton className="h-96 w-full rounded-3xl" aria-label="Loading the inbox" />
      ) : visible.length > 0 ? (
        <Card>
          <ul className="divide-y divide-separator">
            {visible.map(q => <Message key={q.id} inquiry={q} onReply={() => onReply(q.id)} />)}
          </ul>
        </Card>
      ) : !error && <PageEmptyState icon={InboxIcon} {...EMPTY[filter]} />}
    </div>
  );
}

function Message({ inquiry: q, onReply }: { inquiry: InquirySummary; onReply: () => void }) {
  const [open, setOpen] = useState(false);
  const outcome = OUTCOME[q.outcome] ?? OUTCOME.held;
  const canReply = !q.repliedAt && !!q.replyTo && q.outcome !== 'system' && q.outcome !== 'duplicate';
  const facts = [
    q.replyTo ?? q.from,
    formatDistanceToNowStrict(new Date(q.receivedAt), { addSuffix: true }),
    q.viaContactForm && 'via the website form',
    q.repliedAt && `replied ${formatDistanceToNowStrict(new Date(q.repliedAt), { addSuffix: true })} ${q.repliedByName ? `by ${q.repliedByName}` : 'automatically'}`,
  ].filter(Boolean);

  return (
    <li className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate font-medium">{q.name || q.replyTo || q.from}</span>
            <Chip size="sm" variant="soft" color={outcome.color} className="shrink-0">{outcome.label}</Chip>
          </div>
          <p className="text-xs tabular-nums text-muted" title={new Date(q.receivedAt).toLocaleString('en-GB')}>{facts.join(' · ')}</p>
        </div>
        {canReply && (
          <Button size="sm" variant="secondary" onPress={onReply}>
            <Reply className="size-4" aria-hidden /> Send reply
          </Button>
        )}
      </div>

      {q.subject && <p className="text-sm font-medium">{q.subject}</p>}
      <p className={`max-w-[75ch] whitespace-pre-wrap break-words text-sm text-muted ${open ? '' : 'line-clamp-2'}`}>
        <Linkified text={q.snippet} />
      </p>
      {q.snippet.length > 160 && (
        <Button size="sm" variant="ghost" className="-ml-3 self-start" aria-expanded={open} onPress={() => setOpen(v => !v)}>
          {open ? 'Show less' : 'Show the whole message'}
        </Button>
      )}
      {q.reasons.length > 0 && <p className="text-xs text-muted"><span className="text-foreground">Why:</span> {q.reasons.join(' · ')}</p>}
      {q.error && <p className="text-xs text-danger-soft-foreground">{q.error}</p>}
    </li>
  );
}

/** Makes web addresses clickable: Gmail's forwarding confirmation is useless without its link. */
function Linkified({ text }: { text: string }) {
  return text.split(/(https?:\/\/[^\s<>"']+)/g).map((part, i) => (
    /^https?:\/\//.test(part)
      ? <Link key={i} href={part} target="_blank" rel="noopener noreferrer" className="inline break-all text-sm">{part}</Link>
      : part
  ));
}
