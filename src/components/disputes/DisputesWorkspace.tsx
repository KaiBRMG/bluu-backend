'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Chip, Disclosure, Skeleton, toast } from '@heroui/react';
import { Segmented } from '@/components/filters/Segmented';
import { LoadError } from '@/components/states/LoadError';
import { Pages } from '@/components/tables/Pages';
import { useDisputesData } from '@/hooks/useDisputesData';
import { pluralise } from '@/lib/salary/salaryFormat';
import type { DisputeDocument } from '@/types/firestore';
import { DisputeLedger } from './DisputeLedger';
import { verdictToast } from './disputeStatus';
import type { DisputeVerdict } from './disputeUi';
import { ReviewRow } from './ReviewRow';

/**
 * Every dispute the agent can see: the ones raised on their sales, then the ones
 * they raised, each open or resolved. The dashboard's column shows only what is
 * waiting; this is the rest.
 *
 * Only the chosen half of each section is mounted, so a feed fetches while it is
 * on screen and four lists never cost four requests.
 */

type Half = 'open' | 'resolved';
const HALVES = [{ value: 'open', label: 'Open' }, { value: 'resolved', label: 'Resolved' }] as const;

/** One paginated server filter. The rows on screen stay until the next ones arrive. */
function useDisputeFeed(filter: string) {
  const { fetchDisputes } = useDisputesData();
  const [disputes, setDisputes] = useState<DisputeDocument[] | null>(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [error, setError] = useState(false);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    // A superseded answer must never land: it would show one page's rows under another's number.
    let cancelled = false;
    fetchDisputes(filter, page)
      .then(result => {
        if (cancelled) return;
        // Ruling on the last row of a page empties it. Step back rather than
        // showing "nothing here" while page 1 is full.
        if (result.disputes.length === 0 && page > 1) {
          setPage(Math.max(1, Math.min(page - 1, result.totalPages)));
          return;
        }
        setDisputes(result.disputes);
        setTotal(result.total);
        setTotalPages(result.totalPages);
        setError(false);
      })
      .catch(err => {
        if (cancelled) return;
        console.error('[disputes] load failed:', err);
        setError(true);
      });
    return () => { cancelled = true; };
  }, [filter, page, nonce, fetchDisputes]);

  const reload = useCallback(() => setNonce(n => n + 1), []);
  /** Takes a decided row away at once, so it cannot be ruled on twice while the list re-reads. */
  const drop = useCallback((id: string) => {
    setDisputes(prev => {
      const left = prev?.filter(d => d.id !== id) ?? null;
      // Nothing left on this page is not yet known to be nothing at all.
      return left?.length === 0 ? null : left;
    });
    setNonce(n => n + 1);
  }, []);

  return { disputes, page, setPage, total, totalPages, error, reload, drop };
}

type Feed = ReturnType<typeof useDisputeFeed>;

/** Failed, loading, empty, or rows with their count and pages. */
function FeedBody({ feed, empty, children }: { feed: Feed; empty: string; children: (disputes: DisputeDocument[]) => ReactNode }) {
  const { disputes, total, page, totalPages } = feed;
  if (feed.error) return <LoadError message="These disputes could not be read." onRetry={feed.reload} />;
  if (!disputes) {
    return (
      <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading disputes">
        {[0, 1].map(i => <Skeleton key={i} className="h-28 rounded-2xl" />)}
      </div>
    );
  }
  if (disputes.length === 0) return <p className="py-4 text-sm text-muted">{empty}</p>;
  return (
    <div className="flex flex-col gap-3">
      {children(disputes)}
      <p className="text-xs tabular-nums text-muted">{totalPages > 1 ? `Showing ${disputes.length} of ${total}` : pluralise(total, 'dispute')}</p>
      <Pages page={page} totalPages={totalPages} onPageChange={feed.setPage} />
    </div>
  );
}

function ReviewFeed({ half, timezone, onTotal }: { half: Half; timezone: string; onTotal: (total: number) => void }) {
  const open = half === 'open';
  const { setCaApproval } = useDisputesData();
  const feed = useDisputeFeed(open ? 'assigned-pending' : 'assigned-resolved');
  const { disputes, total, drop } = feed;

  useEffect(() => {
    if (open && disputes) onTotal(total);
  }, [open, disputes, total, onTotal]);

  const rule = useCallback(async (id: string, verdict: DisputeVerdict, reason?: string) => {
    try {
      const { transferResult } = await setCaApproval(id, verdict, reason);
      toast.success(verdictToast(verdict, transferResult));
      drop(id);
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Could not update this dispute');
      throw err;
    }
  }, [setCaApproval, drop]);

  return (
    <FeedBody feed={feed} empty={open ? 'Nothing waiting on you.' : 'No disputes on your sales have been resolved yet.'}>
      {rows => (
        <ul className="flex flex-col gap-2">
          {rows.map(d => <ReviewRow key={d.id} dispute={d} timezone={timezone} onAction={open ? rule : undefined} />)}
        </ul>
      )}
    </FeedBody>
  );
}

function ClaimsFeed({ half, timezone }: { half: Half; timezone: string }) {
  const open = half === 'open';
  const feed = useDisputeFeed(open ? 'created-unresolved' : 'created-resolved');
  return (
    <FeedBody
      feed={feed}
      empty={open
        ? 'You have no open disputes. Found a sale that should be yours? Claim it with New dispute.'
        : 'None of your disputes have been resolved yet.'}
    >
      {rows => <DisputeLedger disputes={rows} timezone={timezone} />}
    </FeedBody>
  );
}

export function DisputesWorkspace({ timezone }: { timezone: string }) {
  const [review, setReview] = useState<Half>('open');
  const [claims, setClaims] = useState<Half>('open');
  const [waiting, setWaiting] = useState(0);

  return (
    <div className="flex flex-col gap-8">
      <Section
        id="disputes-review"
        title="Needs your review"
        count={waiting}
        note="Sales on your report that someone else has claimed. Approving moves the sale off your report and onto theirs."
        half={review}
        onHalfChange={setReview}
      >
        <ReviewFeed key={review} half={review} timezone={timezone} onTotal={setWaiting} />
      </Section>

      <Section
        id="disputes-mine"
        title="Your disputes"
        note="Sales you have claimed. Once the chat agent holding one approves it, it moves to your report."
        half={claims}
        onHalfChange={setClaims}
      >
        <ClaimsFeed key={claims} half={claims} timezone={timezone} />
      </Section>

      <Disclosure>
        <Disclosure.Heading>
          <Disclosure.Trigger className="flex items-center gap-2 rounded-lg text-sm font-medium">
            How disputes work
            <Disclosure.Indicator />
          </Disclosure.Trigger>
        </Disclosure.Heading>
        <Disclosure.Content>
          <Disclosure.Body className="max-w-prose px-0 pt-2 text-sm text-pretty text-muted">
            Every sale inside your shift is credited to you automatically. If a sale should be yours but sits with
            another chat agent, for example because it was sent during your shift, dispute it here. The agent it sits
            with reviews it, and their approval moves the sale off their report and onto yours straight away. Your own
            sales are under My Salary, on the Sales report tab.
          </Disclosure.Body>
        </Disclosure.Content>
      </Disclosure>
    </div>
  );
}

function Section({ id, title, count = 0, note, half, onHalfChange, children }: {
  id: string;
  title: string;
  count?: number;
  note: string;
  half: Half;
  onHalfChange: (half: Half) => void;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 id={id} className="text-base font-medium">{title}</h3>
            {count > 0 && <Chip size="sm" variant="soft" color="warning" className="tabular-nums">{count}</Chip>}
          </div>
          <p className="max-w-prose text-sm text-pretty text-muted">{note}</p>
        </div>
        <Segmented aria-labelledby={id} size="sm" value={half} options={HALVES} onChange={onHalfChange} />
      </div>
      {children}
    </section>
  );
}
