'use client';

import { useCallback, useEffect, useState } from 'react';
import { ChevronRightIcon, HistoryIcon } from 'lucide-react';
import { Button, Modal, Skeleton } from '@heroui/react';
import { PersonLabel } from '@/components/people/PersonLabel';
import { LoadError } from '@/components/states/LoadError';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { Pages } from '@/components/tables/Pages';
import { PlainTable } from '@/components/tables/PlainTable';
import { GroupHeaderRow } from '@/components/smm/shared/GroupHeaderRow';
import { ApprovalBadge, SubmissionStatusBadge } from '@/components/smm/shared/badges';
import { formatMoney, formatRoundDate } from '@/lib/smm/format';
import { cn } from '@/lib/utils';
import { useSmmBonus, type PreviousRound } from '@/hooks/useSmmBonus';
import { format } from 'date-fns';

/**
 * Paginated previous-rounds view shared by both pages.
 *  - scope="me":  the caller's own submissions, one payout line per round
 *  - scope="all": every user's submissions, sub-grouped by user with per-user payout
 */
export function PreviousRoundsDialog({
  open,
  onOpenChange,
  scope,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scope: 'me' | 'all';
}) {
  const { fetchPreviousRounds } = useSmmBonus();
  const [rounds, setRounds] = useState<PreviousRound[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (p: number) => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchPreviousRounds(scope, p);
      setRounds(data.rounds);
      setTotalPages(data.totalPages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load rounds');
    } finally {
      setLoading(false);
    }
  }, [fetchPreviousRounds, scope]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a fetch: the loading state is set as it starts
    if (open) load(page);
  }, [open, page, load]);

  // Each opening starts on the newest page.
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) setPage(1);
  }

  return (
    <Modal.Backdrop isOpen={open} onOpenChange={onOpenChange}>
      <Modal.Container size="lg" scroll="inside">
        <Modal.Dialog className="sm:max-w-4xl">
          <Modal.CloseTrigger />
          <Modal.Header>
            <Modal.Heading>Previous rounds</Modal.Heading>
          </Modal.Header>
          <Modal.Body className="flex flex-col gap-6 text-foreground">
            {loading ? (
              <div className="flex flex-col gap-2" role="status" aria-label="Loading rounds">
                {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-10 w-full rounded-lg" />)}
              </div>
            ) : error ? (
              <LoadError message={error} onRetry={() => load(page)} />
            ) : rounds.length === 0 ? (
              <PageEmptyState icon={HistoryIcon} title="No previous rounds" />
            ) : (
              rounds.map(r => <RoundBlock key={r.round.id} data={r} scope={scope} />)
            )}
            <Pages page={page} totalPages={totalPages} onPageChange={setPage} />
          </Modal.Body>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

function RoundBlock({ data, scope }: { data: PreviousRound; scope: 'me' | 'all' }) {
  const { round, submissions, userTotals } = data;
  const [open, setOpen] = useState(true);

  return (
    <section>
      <Button fullWidth variant="ghost" className="justify-start" aria-expanded={open} onPress={() => setOpen(o => !o)}>
        <ChevronRightIcon className={cn('size-4 shrink-0 text-muted transition-transform', open && 'rotate-90')} />
        <span className="text-sm font-semibold">
          {formatRoundDate(round.roundDateStart)} – {formatRoundDate(round.roundDateEnd)}
        </span>
      </Button>

      {open && (scope === 'all'
        ? <AllScopeTable submissions={submissions} userTotals={userTotals} />
        : <MeScopeTable submissions={submissions} total={userTotals[0]?.total ?? 0} />)}
    </section>
  );
}

function RoundHead() {
  return (
    <thead className="table__header">
      <tr>
        {['Account', 'Submitted', 'Bonus', 'Status', 'Approval'].map(h => <th key={h} className="table__column">{h}</th>)}
      </tr>
    </thead>
  );
}

function SubmissionCells({ s }: { s: PreviousRound['submissions'][number] }) {
  return (
    <tr className="table__row">
      <td className="table__cell font-medium">{s.accountName}</td>
      <td className="table__cell whitespace-nowrap">{s.submissionDate ? format(new Date(s.submissionDate), 'PP') : '—'}</td>
      <td className="table__cell tabular-nums">{formatMoney(s.bonusAmount)}</td>
      <td className="table__cell"><SubmissionStatusBadge status={s.status} /></td>
      <td className="table__cell"><ApprovalBadge value={s.adminApproval} /></td>
    </tr>
  );
}

function MeScopeTable({ submissions, total }: { submissions: PreviousRound['submissions']; total: number }) {
  return (
    <PlainTable aria-label="Your submissions in this round">
      <RoundHead />
      <tbody className="table__body">
        {submissions.map(s => <SubmissionCells key={s.id} s={s} />)}
        <tr className="table__row font-semibold">
          <td className="table__cell" colSpan={2}>Payout</td>
          <td className="table__cell tabular-nums" colSpan={3}>{formatMoney(total)}</td>
        </tr>
      </tbody>
    </PlainTable>
  );
}

function AllScopeTable({
  submissions,
  userTotals,
}: {
  submissions: PreviousRound['submissions'];
  userTotals: PreviousRound['userTotals'];
}) {
  // Sub-group submissions by submittedBy; append that user's payout row.
  const byUser = new Map<string, PreviousRound['submissions']>();
  for (const s of submissions) {
    if (!byUser.has(s.submittedBy)) byUser.set(s.submittedBy, []);
    byUser.get(s.submittedBy)!.push(s);
  }
  const totalFor = (uid: string) => userTotals.find((t) => t.uid === uid)?.total ?? 0;

  // Collapsed submitter sub-groups (uids). Expanded by default.
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const toggle = (uid: string) => setCollapsed((prev) => {
    const next = new Set(prev);
    if (next.has(uid)) next.delete(uid); else next.add(uid);
    return next;
  });

  return (
    <PlainTable aria-label="Submissions in this round by person">
      <RoundHead />
      <tbody className="table__body">
        {[...byUser.entries()].flatMap(([uid, subs]) => {
          const open = !collapsed.has(uid);
          return [
            <GroupHeaderRow key={`u-${uid}`} open={open} onToggle={() => toggle(uid)} colSpan={5} buttonClassName="pl-4">
              <PersonLabel name={subs[0].submittedByName ?? ''} photoURL={subs[0].submittedByPhotoURL ?? null} />
            </GroupHeaderRow>,
            ...(open ? [
              ...subs.map(s => <SubmissionCells key={s.id} s={s} />),
              <tr key={`t-${uid}`} className="table__row font-medium">
                <td className="table__cell text-right text-muted" colSpan={2}>Payout</td>
                <td className="table__cell tabular-nums" colSpan={3}>{formatMoney(totalFor(uid))}</td>
              </tr>,
            ] : []),
          ];
        })}
      </tbody>
    </PlainTable>
  );
}
