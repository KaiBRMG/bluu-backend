'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ListChecks, Plus } from 'lucide-react';
import { Button, Card, Chip, Skeleton } from '@heroui/react';
import { useAuth } from '@/components/AuthProvider';
import { EntriesByCreator } from '@/components/campaign/EntriesByCreator';
import { codeOf, sumUnpaid, unpaidOf } from '@/components/campaign/entryModel';
import { StatusChip } from '@/components/campaign/entryUi';
import { NewEntryDialog } from '@/components/campaign/NewEntryDialog';
import { useEntryActions } from '@/components/campaign/useEntryActions';
import { PageActions } from '@/components/frame/PageTitleContext';
import { LoadError } from '@/components/states/LoadError';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { useMyCustoms } from '@/hooks/useCampaignEntries';
import { useContentCreators } from '@/hooks/useCreators';
import { useNow } from '@/hooks/useNow';
import { formatAmount, sortByStatus, type CampaignEntry } from '@/lib/campaignTracking';
import { isOverdue } from '@/lib/timezone';
import { readUrlParams, writeUrlParams } from '@/lib/urlParams';
import { CUSTOM_TYPES, CreatorCustoms, type CustomFilters } from './components/CreatorCustoms';
import { NeedsInfo } from './components/NeedsInfo';

/**
 * CA Portal → Custom Requests, an Index (REDESIGN.md §4.4): what was sent back
 * to the viewer, their own requests across every creator, then one creator's
 * full list.
 */
export default function CustomRequestsPage() {
  const { user } = useAuth();
  const creators = useContentCreators();
  const mine = useMyCustoms(user?.uid ?? null);
  const now = useNow();
  const { act, dialogs, people, personOf, create } = useEntryActions(creators);
  const [adding, setAdding] = useState(false);
  const [filters, setFilters] = useState<CustomFilters>(() => {
    const params = readUrlParams();
    return {
      creator: params.get('creator'), types: params.getAll('type'), q: params.get('q') ?? '',
      completed: params.get('completed') === '1', archived: params.get('archived') === '1',
    };
  });

  useEffect(() => {
    const params = new URLSearchParams();
    if (filters.creator) params.set('creator', filters.creator);
    filters.types.forEach(type => params.append('type', type));
    if (filters.q) params.set('q', filters.q);
    if (filters.completed) params.set('completed', '1');
    if (filters.archived) params.set('archived', '1');
    writeUrlParams(params);
  }, [filters]);

  const byId = useMemo(() => new Map(creators.map(c => [c.creatorID, c])), [creators]);
  // Late in the zone the date was quoted in, else the creator's own; never the viewer's.
  const isLate = useCallback(
    (e: CampaignEntry) => e.status !== 'Completed' && e.status !== 'Archived'
      && isOverdue(e.dueDate, e.dueDateTimezone || byId.get(e.creatorID)?.defaultTimezone, now),
    [byId, now],
  );

  // Requests of archived creators are left out. An empty creator list means it
  // is still loading, not that nobody is active. A finished request stays until it is paid.
  const own = useMemo(() => {
    if (!mine.rows || (mine.rows.length > 0 && byId.size === 0)) return null;
    return mine.rows.filter(e => byId.has(e.creatorID) && (e.status !== 'Completed' || unpaidOf(e) > 0));
  }, [mine.rows, byId]);
  const sentBack = useMemo(() => own?.filter(e => e.status === 'Rejected') ?? [], [own]);
  const active = useMemo(() => own && sortByStatus(own.filter(e => e.status !== 'Rejected')).sort((a, b) => Number(isLate(b)) - Number(isLate(a))), [own, isLate]);
  const unpaid = sumUnpaid(own ?? []);
  const late = active?.filter(isLate).length ?? 0;

  let body;
  if (mine.failed) body = <LoadError message="Your requests could not be read." onRetry={mine.retry} />;
  else if (active === null) body = <Skeleton className="h-48 w-full rounded-3xl" aria-label="Loading your requests" />;
  else if (active.length === 0) body = <Card><PageEmptyState icon={ListChecks} title="Nothing under way" description="Your requests show here until they are made and paid." /></Card>;
  else {
    body = (
      <EntriesByCreator
        entries={active} creators={creators} onOpen={entry => act('open', entry)}
        detailOf={entry => (
          <>
            <span className="mr-auto tabular-nums">{codeOf(entry)}</span>
            {isLate(entry) && <Chip size="sm" variant="soft" color="danger">Overdue</Chip>}
            <StatusChip status={entry.status} />
          </>
        )}
      />
    );
  }

  return (
    <>
      <PageActions>
        <Button size="sm" className="ml-auto" onPress={() => setAdding(true)}>
          <Plus className="size-4" aria-hidden /> New request
        </Button>
      </PageActions>

      <div className="flex flex-col gap-8">
        <NeedsInfo entries={sentBack} nameOf={id => byId.get(id)?.stageName ?? id} onOpen={entry => act('open', entry)} />
        <section aria-labelledby="mine" className="flex flex-col gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="mine" className="text-base font-medium">Your requests</h2>
              {late > 0 && <Chip size="sm" variant="soft" color="danger" className="tabular-nums">{late} overdue</Chip>}
            </div>
            {unpaid > 0 && (
              <p className="mt-1 max-w-prose text-sm text-muted">
                <span className="tabular-nums text-foreground">{formatAmount(unpaid)}</span> unpaid in all{sentBack.some(e => unpaidOf(e) > 0) && ', requests that need info included'}.
                {' '}Follow up until it is paid. Archive it if the fan or creator cannot go on, or transfer it if you no longer work with the creator.
              </p>
            )}
          </div>
          {body}
        </section>
        <CreatorCustoms
          creators={creators} filters={filters} onFiltersChange={changes => setFilters(prev => ({ ...prev, ...changes }))}
          people={people} personOf={personOf} isLate={isLate} onAction={act}
        />
      </div>

      {dialogs}
      {adding && (
        <NewEntryDialog
          title="New custom request" types={CUSTOM_TYPES} creators={creators} creatorId={filters.creator}
          note="The account manager approves every request before the creator sees it."
          onCreate={create} onClose={() => setAdding(false)}
        />
      )}
    </>
  );
}
