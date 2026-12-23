'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { Ellipsis, ListChecks, UserRound } from 'lucide-react';
import { Button, Card, Link, Skeleton, Switch } from '@heroui/react';
import { codeOf, paidOf, typeLabel, unpaidOf } from './entryModel';
import { EntryMenu, StatusChip, type EntryAction } from './entryUi';
import { FilterBar } from '@/components/filters/FilterBar';
import { OptionSelect, type Option } from '@/components/smm/shared/OptionSelect';
import { LoadError } from '@/components/states/LoadError';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { Pages } from '@/components/tables/Pages';
import { PlainTable } from '@/components/tables/PlainTable';
import { useAgentCustoms, useCreatorCustoms } from '@/hooks/useCampaignEntries';
import { sortByStatus, type CampaignEntry, type Creator, type CRType } from '@/lib/campaignTracking';
import { formatDueDay } from '@/lib/utils/dayFormat';
import type { RequestFilters } from './useRequestFilters';

const PAGE_SIZE = 20;
export const CUSTOM_TYPES: CRType[] = ['CR', 'Call', 'Item'];

/**
 * Every request of one creator, whoever made it, or (with `agents`) of one chat
 * agent, for every creator. Nothing is read until one is chosen.
 */
export function RequestList({ creators, agents, manager = false, filters, onFiltersChange, people, personOf, isLate, onAction }: {
  creators: Creator[];
  /** Offers a chat agent as the other way in. */
  agents?: Option[];
  /** Shows the priority and the manager's actions. */
  manager?: boolean;
  filters: RequestFilters;
  onFiltersChange: (changes: Partial<RequestFilters>) => void;
  people: Record<string, string>;
  personOf: (uid: string) => ReactNode;
  isLate: (entry: CampaignEntry) => boolean;
  onAction: (action: EntryAction, entry: CampaignEntry) => void;
}) {
  const agent = agents ? filters.agent : null;
  const ofCreator = useCreatorCustoms(filters.creator, filters.completed);
  const ofAgent = useAgentCustoms(agent);
  const { failed, retry, rows: read } = agent ? ofAgent : ofCreator;
  const chosen = filters.creator ?? agent;
  const names = useMemo(() => new Map(creators.map(c => [c.creatorID, c.stageName])), [creators]);
  // An agent's requests come back for every creator, archived ones and finished
  // requests included; the first are left out, the second only show when asked for.
  const rows = useMemo(() => {
    if (!agent || !read) return read;
    if (read.length > 0 && names.size === 0) return null;
    return read.filter(e => names.has(e.creatorID) && (filters.completed || e.status !== 'Completed'));
  }, [read, agent, filters.completed, names]);
  const [chosenPage, setPage] = useState(1);
  const change = (changes: Partial<RequestFilters>) => {
    setPage(1);
    onFiltersChange(changes);
  };

  const { found, facets } = useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    // A search reaches archived requests too: an old code must always be findable.
    const matching = sortByStatus((rows ?? []).filter(e => q
      ? [e.CR, e.fanName, e.profileLink, agent ? names.get(e.creatorID) : people[e.createdBy]].some(text => text?.toLowerCase().includes(q))
      : (e.status === 'Archived') === filters.archived));
    return {
      found: filters.types.length ? matching.filter(e => filters.types.includes(e.type)) : matching,
      facets: CUSTOM_TYPES.map(type => ({ value: type, label: typeLabel(type), count: matching.filter(e => e.type === type).length })),
    };
  }, [rows, filters, people, names, agent]);
  const totalPages = Math.max(1, Math.ceil(found.length / PAGE_SIZE));
  const page = Math.min(chosenPage, totalPages);
  const hasFilters = filters.types.length > 0 || filters.q.trim() !== '';
  const clear = () => change({ types: [], q: '' });

  let body;
  if (!chosen) {
    body = <Card><PageEmptyState icon={UserRound} title={agents ? 'Choose a creator or a chat agent' : 'Choose a creator'}
      description={agents ? 'All of their requests show here.' : 'All of their requests show here, whoever made them.'} /></Card>;
  } else if (failed) {
    body = <LoadError message="These requests could not be read." onRetry={retry} />;
  } else if (rows === null) {
    body = <Skeleton className="h-64 w-full rounded-3xl" aria-label="Loading requests" />;
  } else if (found.length === 0) {
    body = (
      <Card>
        {hasFilters
          ? <PageEmptyState title="Nothing matches" description="Your search or filters are hiding the rest." action={<Button variant="secondary" onPress={clear}>Clear filters</Button>} />
          : filters.archived
            ? <PageEmptyState icon={ListChecks} title="Nothing archived" />
            : <PageEmptyState icon={ListChecks} title={filters.completed ? 'No custom requests yet' : 'Nothing under way'}
                action={filters.completed ? undefined : <Button variant="secondary" onPress={() => change({ completed: true })}>Show completed</Button>} />}
      </Card>
    );
  } else {
    body = (
      <>
        <PlainTable aria-labelledby="all-requests" className="[&_.chip]:whitespace-nowrap [&_table]:min-w-xl">
          <thead className="table__header">
            <tr>
              <th scope="col" className="table__column">Request</th>
              <th scope="col" className="table__column">Status</th>
              {manager && <th scope="col" className="table__column">Priority</th>}
              <th scope="col" className="table__column">Due</th>
              <th scope="col" className="table__column">Paid</th>
              <th scope="col" className="table__column">{agent ? 'Creator' : 'Created by'}</th>
              <th scope="col" className="table__column"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody className="table__body">
            {found.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(entry => {
              const late = isLate(entry);
              return (
                <tr key={entry.id} className="table__row">
                  <th scope="row" className="table__cell text-left font-normal">
                    <span className="flex flex-col items-start">
                      <Link onPress={() => onAction('open', entry)} className="font-medium text-foreground [overflow-wrap:anywhere]">{entry.fanName}</Link>
                      <span className="whitespace-nowrap text-xs tabular-nums text-muted">{codeOf(entry)}</span>
                    </span>
                  </th>
                  <td className="table__cell"><StatusChip status={entry.status} /></td>
                  {manager && <td className="table__cell text-muted">{entry.priority ?? '—'}</td>}
                  <td className={`table__cell tabular-nums ${late ? 'text-danger-soft-foreground' : 'text-muted'}`}>
                    {entry.dueDate ? formatDueDay(entry.dueDate) : '—'}{late && ' · Overdue'}
                  </td>
                  <td className={`table__cell whitespace-nowrap tabular-nums ${unpaidOf(entry) > 0 ? 'text-danger-soft-foreground' : ''}`}>{paidOf(entry)}</td>
                  <td className="table__cell">{agent ? names.get(entry.creatorID) : personOf(entry.createdBy)}</td>
                  <td className="table__cell text-right">
                    <EntryMenu entry={entry} manager={manager} onAction={onAction}>
                      <Button isIconOnly size="sm" variant="ghost" aria-label={`Actions for ${entry.CR}`}>
                        <Ellipsis className="size-4" aria-hidden />
                      </Button>
                    </EntryMenu>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </PlainTable>
        <Pages page={page} totalPages={totalPages} onPageChange={setPage} />
      </>
    );
  }

  return (
    <section aria-labelledby="all-requests" className="flex flex-col gap-3">
      <h2 id="all-requests" className="text-base font-medium">{agents ? 'All requests' : 'All requests by creator'}</h2>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <OptionSelect
          aria-label="Creator" placeholder="Choose a creator" variant="primary" className="w-56" value={filters.creator ?? ''}
          options={creators.map(c => ({ value: c.creatorID, label: c.stageName }))} onChange={creator => change({ creator, agent: null })}
        />
        {agents && (
          <OptionSelect
            aria-label="Chat agent" placeholder="or a chat agent" variant="primary" className="w-56" value={filters.agent ?? ''}
            options={agents} onChange={agent => change({ agent, creator: null })}
          />
        )}
        <Switch className="sm:ml-auto" isSelected={filters.completed} isDisabled={filters.archived} onChange={completed => change({ completed })}>
          <Switch.Content>
            <Switch.Control><Switch.Thumb /></Switch.Control>
            Show completed
          </Switch.Content>
        </Switch>
        <Switch isSelected={filters.archived} onChange={archived => change({ archived })}>
          <Switch.Content>
            <Switch.Control><Switch.Thumb /></Switch.Control>
            Archived only
          </Switch.Content>
        </Switch>
      </div>
      {chosen && rows !== null && rows.length > 0 && (
        <FilterBar
          searchLabel={`Search requests by code, fan, link or ${agent ? 'creator' : 'person'}`} placeholder={`Search code, fan, link or ${agent ? 'creator' : 'person'}`}
          query={filters.q} onQueryChange={q => change({ q })}
          filters={[{ key: 'type', label: 'Type', facets, selected: filters.types, onChange: types => change({ types }) }]}
          hasFilters={hasFilters} onClearAll={clear}
        />
      )}
      {body}
    </section>
  );
}
