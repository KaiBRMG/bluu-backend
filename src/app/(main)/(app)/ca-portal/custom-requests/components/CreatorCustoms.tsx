'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { Ellipsis, ListChecks, UserRound } from 'lucide-react';
import { Button, Card, Link, Skeleton, Switch } from '@heroui/react';
import { codeOf, paidOf, typeLabel, unpaidOf } from '@/components/campaign/entryModel';
import { EntryMenu, StatusChip, type EntryAction } from '@/components/campaign/entryUi';
import { FilterBar } from '@/components/filters/FilterBar';
import { OptionSelect } from '@/components/smm/shared/OptionSelect';
import { LoadError } from '@/components/states/LoadError';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { Pages } from '@/components/tables/Pages';
import { PlainTable } from '@/components/tables/PlainTable';
import { useCreatorCustoms } from '@/hooks/useCampaignEntries';
import { sortByStatus, type CampaignEntry, type Creator, type CRType } from '@/lib/campaignTracking';
import { formatDueDay } from '@/lib/utils/dayFormat';

const PAGE_SIZE = 20;
export const CUSTOM_TYPES: CRType[] = ['CR', 'Call', 'Item'];

export interface CustomFilters {
  creator: string | null;
  types: string[];
  q: string;
  completed: boolean;
  /** Archived requests instead of the rest. */
  archived: boolean;
}

/** One creator's requests, whoever made them. Nothing is read until a creator is chosen. */
export function CreatorCustoms({ creators, filters, onFiltersChange, people, personOf, isLate, onAction }: {
  creators: Creator[];
  filters: CustomFilters;
  onFiltersChange: (changes: Partial<CustomFilters>) => void;
  people: Record<string, string>;
  personOf: (uid: string) => ReactNode;
  isLate: (entry: CampaignEntry) => boolean;
  onAction: (action: EntryAction, entry: CampaignEntry) => void;
}) {
  const { rows, failed, retry } = useCreatorCustoms(filters.creator, filters.completed);
  const [chosenPage, setPage] = useState(1);
  const change = (changes: Partial<CustomFilters>) => {
    setPage(1);
    onFiltersChange(changes);
  };

  const { found, facets } = useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    // A search reaches archived requests too: an old code must always be findable.
    const matching = sortByStatus((rows ?? []).filter(e => q
      ? [e.CR, e.fanName, e.profileLink, people[e.createdBy]].some(text => text?.toLowerCase().includes(q))
      : (e.status === 'Archived') === filters.archived));
    return {
      found: filters.types.length ? matching.filter(e => filters.types.includes(e.type)) : matching,
      facets: CUSTOM_TYPES.map(type => ({ value: type, label: typeLabel(type), count: matching.filter(e => e.type === type).length })),
    };
  }, [rows, filters, people]);
  const totalPages = Math.max(1, Math.ceil(found.length / PAGE_SIZE));
  const page = Math.min(chosenPage, totalPages);
  const hasFilters = filters.types.length > 0 || filters.q.trim() !== '';
  const clear = () => change({ types: [], q: '' });

  let body;
  if (!filters.creator) {
    body = <Card><PageEmptyState icon={UserRound} title="Choose a creator" description="All of their requests show here, whoever made them." /></Card>;
  } else if (failed) {
    body = <LoadError message="This creator’s requests could not be read." onRetry={retry} />;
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
        <PlainTable aria-labelledby="by-creator" className="[&_.chip]:whitespace-nowrap [&_table]:min-w-xl">
          <thead className="table__header">
            <tr>
              <th scope="col" className="table__column">Request</th>
              <th scope="col" className="table__column">Status</th>
              <th scope="col" className="table__column">Due</th>
              <th scope="col" className="table__column">Paid</th>
              <th scope="col" className="table__column">Created by</th>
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
                  <td className={`table__cell tabular-nums ${late ? 'text-danger-soft-foreground' : 'text-muted'}`}>
                    {entry.dueDate ? formatDueDay(entry.dueDate) : '—'}{late && ' · Overdue'}
                  </td>
                  <td className={`table__cell whitespace-nowrap tabular-nums ${unpaidOf(entry) > 0 ? 'text-danger-soft-foreground' : ''}`}>{paidOf(entry)}</td>
                  <td className="table__cell">{personOf(entry.createdBy)}</td>
                  <td className="table__cell text-right">
                    <EntryMenu entry={entry} onAction={onAction}>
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
    <section aria-labelledby="by-creator" className="flex flex-col gap-3">
      <h2 id="by-creator" className="text-base font-medium">All requests by creator</h2>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <OptionSelect
          aria-label="Creator" placeholder="Choose a creator" variant="primary" className="mr-auto w-64" value={filters.creator ?? ''}
          options={creators.map(c => ({ value: c.creatorID, label: c.stageName }))} onChange={creator => change({ creator })}
        />
        <Switch isSelected={filters.completed} isDisabled={filters.archived} onChange={completed => change({ completed })}>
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
      {filters.creator && rows !== null && rows.length > 0 && (
        <FilterBar
          searchLabel="Search requests by code, fan, link or person" placeholder="Search code, fan, link or person"
          query={filters.q} onQueryChange={q => change({ q })}
          filters={[{ key: 'type', label: 'Type', facets, selected: filters.types, onChange: types => change({ types }) }]}
          hasFilters={hasFilters} onClearAll={clear}
        />
      )}
      {body}
    </section>
  );
}
