'use client';

import { useCallback, useEffect, useState } from 'react';
import { format } from 'date-fns';
import { Button, Card, Popover, Skeleton } from '@heroui/react';
import { LoadError } from '@/components/states/LoadError';
import { PlainTable } from '@/components/tables/PlainTable';
import { ApprovalBadge } from '@/components/smm/shared/badges';
import { PreviousRoundsDialog } from '@/components/smm/shared/PreviousRoundsDialog';
import { formatMoney, formatRoundDate } from '@/lib/smm/format';
import { useSmmBonus, type CurrentRoundMe } from '@/hooks/useSmmBonus';

/** Long sysComments collapse into a hover card. */
function SysCommentsCell({ text }: { text: string }) {
  if (!text) return <span className="text-muted">—</span>;
  const firstLine = text.split('\n')[0];
  const hasMore = text.includes('\n');
  if (!hasMore && firstLine.length <= 24) return <span className="text-sm">{firstLine}</span>;
  return (
    <Popover>
      <Button variant="ghost" size="sm" className="px-1 font-normal">
        {firstLine.length > 24 ? firstLine.slice(0, 24) + '…' : firstLine}
      </Button>
      <Popover.Content className="max-w-72">
        <Popover.Dialog aria-label="System comments">
          <p className="text-sm whitespace-pre-wrap break-words">{text}</p>
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
}

/**
 * Dashboard "💰 Bonus System" section: current round header, the caller's
 * approved payout, their submissions this round, and previous rounds.
 * Reflects approved earnings only (userTotals is credited on approval).
 */
export function BonusSection() {
  const { fetchCurrentMe } = useSmmBonus();
  const [data, setData] = useState<CurrentRoundMe | null>(null);
  const [loading, setLoading] = useState(true);
  const [prevOpen, setPrevOpen] = useState(false);

  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await fetchCurrentMe());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load your bonus');
    } finally {
      setLoading(false);
    }
  }, [fetchCurrentMe]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a fetch: the loading state is set as it starts
    load();
  }, [load]);

  return (
    <Card>
      <Card.Header className="flex-row flex-wrap items-end justify-between gap-3">
        <div>
          <Card.Title>💰 Bonus System</Card.Title>
          {loading ? (
            <Skeleton className="mt-1 h-4 w-48 rounded-md" />
          ) : data?.round ? (
            <>
              <Card.Description>
                Current Round: {formatRoundDate(data.round.roundDateStart)} – {formatRoundDate(data.round.roundDateEnd)}
              </Card.Description>
              <p className="mt-0.5 text-sm">
                Your current payout for this round:{' '}
                <span className="font-semibold tabular-nums">{formatMoney(data.myTotal)}</span>
              </p>
            </>
          ) : !error && (
            <Card.Description>No active bonus round.</Card.Description>
          )}
        </div>
        <Button variant="outline" size="sm" onPress={() => setPrevOpen(true)}>Show Previous Rounds</Button>
      </Card.Header>

      <Card.Content>
        {loading ? (
          <Skeleton className="h-24 w-full rounded-lg" />
        ) : error ? (
          <LoadError message={error} onRetry={load} />
        ) : data && data.submissions.length > 0 ? (
          <PlainTable aria-label="Your submissions this round">
            <thead className="table__header">
              <tr>
                {['Account', 'Submitted', 'Bonus', 'System Comments', 'Approval'].map(h => <th key={h} className="table__column">{h}</th>)}
              </tr>
            </thead>
            <tbody className="table__body">
              {data.submissions.map(s => (
                <tr key={s.id} className="table__row">
                  <td className="table__cell font-medium">{s.accountName}</td>
                  <td className="table__cell whitespace-nowrap">
                    {s.submissionDate ? format(new Date(s.submissionDate), 'PP') : '—'}
                  </td>
                  <td className="table__cell tabular-nums">{formatMoney(s.bonusAmount)}</td>
                  <td className="table__cell"><SysCommentsCell text={s.sysComments} /></td>
                  <td className="table__cell"><ApprovalBadge value={s.adminApproval} /></td>
                </tr>
              ))}
            </tbody>
          </PlainTable>
        ) : (
          <p className="py-4 text-center text-sm text-muted">No submissions this round yet.</p>
        )}
      </Card.Content>

      <PreviousRoundsDialog open={prevOpen} onOpenChange={setPrevOpen} scope="me" />
    </Card>
  );
}
