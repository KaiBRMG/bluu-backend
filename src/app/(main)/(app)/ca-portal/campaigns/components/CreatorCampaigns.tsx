'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { Ellipsis, HeartHandshake, UserRound } from 'lucide-react';
import { Button, Card, Chip, Link, Skeleton, Switch } from '@heroui/react';
import { isEntryArchived, paidOf, typeLabel, unpaidOf } from '@/components/campaign/entryModel';
import { EntryMenu, type EntryAction } from '@/components/campaign/entryUi';
import { FilterBar } from '@/components/filters/FilterBar';
import { OptionSelect } from '@/components/smm/shared/OptionSelect';
import { LoadError } from '@/components/states/LoadError';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { Pages } from '@/components/tables/Pages';
import { PlainTable } from '@/components/tables/PlainTable';
import { useCreatorCampaigns } from '@/hooks/useCampaignEntries';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import { CAMPAIGN_TYPES, type CampaignEntry, type Creator } from '@/lib/campaignTracking';
import { formatStamp } from '@/lib/utils/dayFormat';

const PAGE_SIZE = 20;

export interface CampaignFilters {
  creator: string | null;
  types: string[];
  q: string;
  archived: boolean;
}

/** One creator's campaigns, whoever made them. Nothing is read until a creator is chosen. */
export function CreatorCampaigns({ creators, filters, onFiltersChange, people, personOf, onAction }: {
  creators: Creator[];
  filters: CampaignFilters;
  onFiltersChange: (changes: Partial<CampaignFilters>) => void;
  people: Record<string, string>;
  personOf: (uid: string) => ReactNode;
  onAction: (action: EntryAction, entry: CampaignEntry) => void;
}) {
  const { timezone } = useViewerTimezone();
  const { rows, failed, retry } = useCreatorCampaigns(filters.creator);
  const [chosenPage, setPage] = useState(1);
  const change = (changes: Partial<CampaignFilters>) => {
    setPage(1);
    onFiltersChange(changes);
  };

  const { found, facets } = useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    const matching = (rows ?? [])
      .filter(e => (filters.archived || !isEntryArchived(e))
        && (!q || [e.fanName, e.profileLink, people[e.createdBy]].some(text => text?.toLowerCase().includes(q))))
      .sort((a, b) => b.createdTime.localeCompare(a.createdTime));
    return {
      found: filters.types.length ? matching.filter(e => filters.types.includes(e.type)) : matching,
      facets: CAMPAIGN_TYPES.map(type => ({ value: type, label: typeLabel(type), count: matching.filter(e => e.type === type).length })),
    };
  }, [rows, filters, people]);
  const totalPages = Math.max(1, Math.ceil(found.length / PAGE_SIZE));
  const page = Math.min(chosenPage, totalPages);
  const hasFilters = filters.types.length > 0 || filters.q.trim() !== '';
  const clear = () => change({ types: [], q: '' });

  let body;
  if (!filters.creator) {
    body = <Card><PageEmptyState icon={UserRound} title="Choose a creator" description="Every campaign with their fans shows here, whoever runs it." /></Card>;
  } else if (failed) {
    body = <LoadError message="This creator’s campaigns could not be read." onRetry={retry} />;
  } else if (rows === null) {
    body = <Skeleton className="h-64 w-full rounded-3xl" aria-label="Loading campaigns" />;
  } else if (found.length === 0) {
    body = (
      <Card>
        {hasFilters
          ? <PageEmptyState title="Nothing matches" description="Your search or filters are hiding the rest." action={<Button variant="secondary" onPress={clear}>Clear filters</Button>} />
          : <PageEmptyState icon={HeartHandshake} title={rows.length ? 'No active campaigns' : 'No campaigns yet'}
              action={rows.length ? <Button variant="secondary" onPress={() => change({ archived: true })}>Show archived</Button> : undefined} />}
      </Card>
    );
  } else {
    body = (
      <>
        <PlainTable aria-labelledby="by-creator" className="[&_.chip]:whitespace-nowrap [&_table]:min-w-xl">
          <thead className="table__header">
            <tr>
              <th scope="col" className="table__column">Fan</th>
              <th scope="col" className="table__column">Type</th>
              <th scope="col" className="table__column">Paid</th>
              <th scope="col" className="table__column">Created</th>
              <th scope="col" className="table__column"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody className="table__body">
            {found.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(entry => (
              <tr key={entry.id} className="table__row">
                <th scope="row" className="table__cell text-left font-normal">
                  <Link onPress={() => onAction('open', entry)} className="font-medium text-foreground [overflow-wrap:anywhere]">{entry.fanName}</Link>
                </th>
                <td className="table__cell">
                  <span className="flex flex-wrap gap-1">
                    <Chip size="sm">{typeLabel(entry.type)}</Chip>
                    {isEntryArchived(entry) && <Chip size="sm" variant="tertiary">Archived</Chip>}
                  </span>
                </td>
                <td className={`table__cell whitespace-nowrap tabular-nums ${unpaidOf(entry) > 0 ? 'text-danger-soft-foreground' : ''}`}>{paidOf(entry)}</td>
                <td className="table__cell">
                  <span className="flex flex-col">
                    <span>{personOf(entry.createdBy)}</span>
                    <span className="whitespace-nowrap text-xs tabular-nums text-muted">{formatStamp(entry.createdTime, timezone)}</span>
                  </span>
                </td>
                <td className="table__cell text-right">
                  <EntryMenu entry={entry} onAction={onAction}>
                    <Button isIconOnly size="sm" variant="ghost" aria-label={`Actions for ${entry.fanName}`}>
                      <Ellipsis className="size-4" aria-hidden />
                    </Button>
                  </EntryMenu>
                </td>
              </tr>
            ))}
          </tbody>
        </PlainTable>
        <Pages page={page} totalPages={totalPages} onPageChange={setPage} />
      </>
    );
  }

  return (
    <section aria-labelledby="by-creator" className="flex flex-col gap-3">
      <h2 id="by-creator" className="text-base font-medium">All campaigns by creator</h2>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <OptionSelect
          aria-label="Creator" placeholder="Choose a creator" variant="primary" className="w-64" value={filters.creator ?? ''}
          options={creators.map(c => ({ value: c.creatorID, label: c.stageName }))} onChange={creator => change({ creator })}
        />
        <Switch isSelected={filters.archived} onChange={archived => change({ archived })}>
          <Switch.Content>
            <Switch.Control><Switch.Thumb /></Switch.Control>
            Show archived
          </Switch.Content>
        </Switch>
      </div>
      {filters.creator && rows !== null && rows.length > 0 && (
        <FilterBar
          searchLabel="Search campaigns by fan, link or person" placeholder="Search fan, link or person" query={filters.q} onQueryChange={q => change({ q })}
          filters={[{ key: 'type', label: 'Type', facets, selected: filters.types, onChange: types => change({ types }) }]}
          hasFilters={hasFilters} onClearAll={clear}
        />
      )}
      {body}
    </section>
  );
}
