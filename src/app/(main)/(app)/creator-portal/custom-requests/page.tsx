'use client';

import { useCallback, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { Button, Skeleton } from '@heroui/react';
import { sumUnpaid, unpaidOf } from '@/components/campaign/entryModel';
import { NewEntryDialog } from '@/components/campaign/NewEntryDialog';
import { CUSTOM_TYPES, RequestList } from '@/components/campaign/RequestList';
import { useEntryActions } from '@/components/campaign/useEntryActions';
import { useIsLate } from '@/components/campaign/useIsLate';
import { useRequestFilters } from '@/components/campaign/useRequestFilters';
import { StatTile } from '@/components/charts/StatTile';
import { PageActions } from '@/components/frame/PageTitleContext';
import { LoadError } from '@/components/states/LoadError';
import { activeChatAgents, useBasicUsers } from '@/hooks/useBasicUsers';
import { useOpenCustoms } from '@/hooks/useCampaignEntries';
import { useContentCreators } from '@/hooks/useCreators';
import { useNow } from '@/hooks/useNow';
import { formatAmount } from '@/lib/campaignTracking';
import { DecisionQueue } from './components/DecisionQueue';
import { ageBands } from './components/requestModel';
import { WorkTable } from './components/WorkTable';

/**
 * Creator Portal → Custom Requests, the first Queue page (REDESIGN.md §4.4):
 * what needs a decision, then what has been decided, across every creator; then
 * the full list for one creator or one chat agent.
 */
export default function ManagerCustomRequestsPage() {
  const creators = useContentCreators();
  const { users } = useBasicUsers();
  const live = useOpenCustoms();
  const now = useNow();
  const isLate = useIsLate(creators);
  const { act, dialogs, people, personOf, create, writes } = useEntryActions(creators, { manager: true });
  const [filters, changeFilters] = useRequestFilters();
  const [adding, setAdding] = useState(false);

  const agents = useMemo(
    () => activeChatAgents(users).map(u => ({ value: u.uid, label: u.displayName || u.uid })).sort((a, b) => a.label.localeCompare(b.label)),
    [users],
  );
  const names = useMemo(() => new Map(creators.map(c => [c.creatorID, c.stageName])), [creators]);
  const nameOf = useCallback((id: string) => names.get(id) ?? id, [names]);

  // Requests of archived creators are left out. An empty creator list means it
  // is still loading, not that nobody is active.
  const rows = useMemo(() => {
    if (!live.rows || (live.rows.length > 0 && names.size === 0)) return null;
    return live.rows.filter(e => names.has(e.creatorID));
  }, [live.rows, names]);
  const waiting = useMemo(
    () => rows?.filter(e => e.status === 'Awaiting Approval').sort((a, b) => a.createdTime.localeCompare(b.createdTime)) ?? [],
    [rows],
  );

  let body;
  if (live.failed) body = <LoadError message="The requests could not be read." onRetry={live.retry} />;
  else if (rows === null) {
    body = (
      <div className="flex flex-col gap-8" role="status" aria-label="Loading requests">
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">{[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-28 rounded-3xl" />)}</div>
        <Skeleton className="h-44 w-full rounded-3xl" />
        <Skeleton className="h-64 w-full rounded-3xl" />
      </div>
    );
  } else {
    const progress = rows.filter(e => e.status === 'In Progress');
    const owed = rows.filter(e => e.status !== 'Archived' && unpaidOf(e) > 0);
    const open = [...waiting, ...progress];
    const ages = ageBands(open, now);
    const late = progress.filter(isLate).length;
    body = (
      <>
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          <StatTile label="Awaiting approval" value={waiting.length} hint={creatorsIn(waiting)} />
          <StatTile label="In progress" value={progress.length} hint={late > 0 ? `${late} overdue` : creatorsIn(progress)} />
          <StatTile label="Unpaid" value={formatAmount(sumUnpaid(owed))} hint={`on ${owed.length} ${owed.length === 1 ? 'request' : 'requests'}`} />
          <StatTile
            label="Open over 30 days" value={ages.older}
            hint={open.length ? `The rest: ${ages.day} under a day, ${ages.week} under a week, ${ages.month} under 30 days` : 'Nothing open'}
          />
        </div>
        <DecisionQueue entries={waiting} writes={writes} now={now} nameOf={nameOf} personOf={personOf} isLate={isLate} onOpen={entry => act('open', entry)} />
        <WorkTable entries={rows} writes={writes} nameOf={nameOf} people={people} personOf={personOf} isLate={isLate} onAction={act} />
      </>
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
        {body}
        <RequestList
          manager creators={creators} agents={agents} filters={filters} onFiltersChange={changeFilters}
          people={people} personOf={personOf} isLate={isLate} onAction={act}
        />
      </div>

      {dialogs}
      {adding && (
        <NewEntryDialog
          title="New custom request" types={CUSTOM_TYPES} creators={creators} creatorId={filters.creator}
          note="It waits for approval before the creator sees it."
          onCreate={create} onClose={() => setAdding(false)}
        />
      )}
    </>
  );
}

function creatorsIn(entries: { creatorID: string }[]): string {
  const count = new Set(entries.map(e => e.creatorID)).size;
  return count === 0 ? 'None' : `for ${count} ${count === 1 ? 'creator' : 'creators'}`;
}
