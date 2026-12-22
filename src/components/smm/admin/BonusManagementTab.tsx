'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button, Skeleton, toast } from '@heroui/react';
import { OptionSelect } from '@/components/smm/shared/OptionSelect';
import { LoadError } from '@/components/states/LoadError';
import { SubmissionsTable } from '@/components/smm/admin/SubmissionsTable';
import { SubmissionDetailDialog } from '@/components/smm/admin/SubmissionDetailDialog';
import { EarningsTable } from '@/components/smm/admin/EarningsTable';
import { StartNewRoundDialog } from '@/components/smm/admin/StartNewRoundDialog';
import { PreviousRoundsDialog } from '@/components/smm/shared/PreviousRoundsDialog';
import { SuggestionsSection } from '@/components/smm/admin/SuggestionsSection';
import { formatRoundDate } from '@/lib/smm/format';
import { useSmmBonus, type CurrentRoundAll } from '@/hooks/useSmmBonus';
import type { SmmSubmission } from '@/types/firestore';

/** Admin bonus management: submissions (75%) + earnings (25%), round controls. */
export function BonusManagementTab() {
  const {
    fetchCurrentAll, startRound, updateSubmission, deleteSubmission, updateUserTotal,
  } = useSmmBonus();

  const [data, setData] = useState<CurrentRoundAll | null>(null);
  const [loading, setLoading] = useState(true);
  // null = follow the default (the round containing today). Set by the picker.
  const [roundId, setRoundId] = useState<string | null>(null);
  // The round the server picks by default — the one whose window contains today.
  const [defaultRoundId, setDefaultRoundId] = useState<string | null>(null);
  const [startOpen, setStartOpen] = useState(false);
  const [prevOpen, setPrevOpen] = useState(false);
  const [selected, setSelected] = useState<SmmSubmission | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);

  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (force = false) => {
    setLoading(true);
    setError(null);
    try {
      const fresh = await fetchCurrentAll(force, roundId ?? undefined);
      setData(fresh);
      // Remember which round the server treats as current, so the picker can
      // label it — it is not simply the newest round.
      if (!roundId) setDefaultRoundId(fresh.round?.id ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load bonus data');
    } finally {
      setLoading(false);
    }
  }, [fetchCurrentAll, roundId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a fetch: the loading state is set as it starts
    load();
  }, [load]);

  const round = data?.round ?? null;
  const rounds = data?.rounds ?? [];

  const handleStartRound = async (start: string, end: string) => {
    await startRound(start, end);
    setRoundId(null); // a new round becomes the default view
    await load(true);
  };

  const handleSaveSubmission = async (
    submissionId: string,
    updates: Partial<Pick<SmmSubmission, 'numLikes' | 'status' | 'bonusAmount' | 'sysComments' | 'adminApproval'>>,
  ) => {
    if (!round) return;
    await updateSubmission(round.id, submissionId, updates);
    const fresh = await fetchCurrentAll(true, roundId ?? undefined);
    setData(fresh);
    // Keep the detail dialog in sync with the refreshed record.
    setSelected((prev) => (prev ? fresh.submissions.find((s) => s.id === prev.id) ?? null : null));
  };

  const handleDeleteSubmission = async (submission: SmmSubmission) => {
    if (!round) return;
    try {
      await deleteSubmission(round.id, submission.id);
      toast.success('Submission deleted');
      await load(true);
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Failed to delete submission');
    }
  };

  const handleUpdateTotal = async (uid: string, amount: number) => {
    if (!round) return;
    await updateUserTotal(round.id, uid, amount);
    await load(true);
  };

  const roundOptions = rounds.map(r => ({
    value: r.id,
    label: `${formatRoundDate(r.roundDateStart)} – ${formatRoundDate(r.roundDateEnd)}${r.id === defaultRoundId ? ' (current)' : ''}`,
  }));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {loading && !round ? (
          <Skeleton className="h-9 w-64 rounded-lg" />
        ) : rounds.length > 0 ? (
          <OptionSelect
            aria-label="Select bonus round"
            variant="primary"
            className="w-full max-w-xs"
            value={round?.id ?? ''}
            options={roundOptions}
            onChange={setRoundId}
          />
        ) : (
          <p className="text-sm text-muted">{error ? '' : 'No active round yet.'}</p>
        )}
        <div className="flex gap-2">
          <Button variant="outline" onPress={() => setPrevOpen(true)}>Show Previous Rounds</Button>
          <Button onPress={() => setStartOpen(true)}>Start New Round</Button>
        </div>
      </div>

      {error ? (
        <LoadError message={error} onRetry={() => load(true)} />
      ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-4">
          <section className="flex min-w-0 flex-col gap-3 xl:col-span-3">
            <h2 className="text-lg font-semibold">Submissions</h2>
            {loading ? (
              <div className="flex flex-col gap-2">
                {Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-10 w-full rounded-lg" />)}
              </div>
            ) : (
              <SubmissionsTable
                submissions={data?.submissions ?? []}
                onView={(s) => { setSelected(s); setDetailOpen(true); }}
                onDelete={handleDeleteSubmission}
              />
            )}
          </section>

          <section className="flex min-w-0 flex-col gap-3">
            <h2 className="text-lg font-semibold">Earnings</h2>
            {loading ? (
              <Skeleton className="h-40 w-full rounded-lg" />
            ) : (
              <EarningsTable totals={data?.userTotals ?? []} onUpdate={handleUpdateTotal} />
            )}
          </section>
        </div>
      )}

      <SuggestionsSection />

      <StartNewRoundDialog open={startOpen} onOpenChange={setStartOpen} onStart={handleStartRound} />
      <PreviousRoundsDialog open={prevOpen} onOpenChange={setPrevOpen} scope="all" />
      <SubmissionDetailDialog
        submission={selected}
        open={detailOpen}
        onOpenChange={setDetailOpen}
        onSave={handleSaveSubmission}
      />
    </div>
  );
}
