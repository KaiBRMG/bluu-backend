'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Users } from 'lucide-react';
import { Button, Skeleton } from '@heroui/react';
import { AttrChip, BasisTag, fanReportHref } from '@/components/analytics/analyticsUi';
import { LoadError } from '@/components/states/LoadError';
import { CreatorChip } from '@/components/creators/CreatorChip';
import { FilterBar } from '@/components/filters/FilterBar';
import { OptionSelect } from '@/components/filters/OptionSelect';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { Pages } from '@/components/tables/Pages';
import { PlainTable } from '@/components/tables/PlainTable';
import { useAnalytics } from '@/hooks/useAnalytics';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { daysAgo } from '@/lib/analytics/analyticsFormat';
import type { FanDirectory as FanDirectoryData, FanDirectoryFilter, FanDirectoryRow, FanDirectorySort } from '@/lib/analytics/analyticsTypes';
import { FAN_PLATFORM_LABEL } from '@/lib/fans/fanIdentity';
import { formatUsd, pluralise } from '@/lib/salary/salaryFormat';
import { cn } from '@/lib/utils';

/**
 * Every fan in the viewer's scope, one row per fan with every creator folded
 * together; the row opens the fan's report. Search matches a name, the start of
 * an OnlyFans id, a handle, or a pasted profile link. Each filter carries its
 * own count (after the search). The page owns the state, which is in the address.
 */

const FILTERS: Array<{ value: Exclude<FanDirectoryFilter, 'all'>; label: string }> = [
  { value: 'customs', label: 'Has customs' },
  { value: 'owes', label: 'Owes money' },
  { value: 'unnamed', label: 'No name' },
  { value: 'unmatched', label: 'Handle only' },
];
const SORTS: Array<{ value: FanDirectorySort; label: string }> = [
  { value: 'spend', label: 'Biggest spenders' },
  { value: 'recent', label: 'Most recent' },
  { value: 'customs', label: 'Most customs' },
  { value: 'name', label: 'Name' },
];
const PAGE_SIZE = 50;

export interface DirectoryState {
  q: string;
  filter: FanDirectoryFilter;
  sort: FanDirectorySort;
}

export function FanDirectory({ creatorId, q: input, filter, sort, onChange }: DirectoryState & {
  creatorId: string | null;
  onChange: (next: Partial<DirectoryState>) => void;
}) {
  const router = useRouter();
  const top = useRef<HTMLElement>(null);
  const q = useDebouncedValue(input.trim(), 250);
  // The page belongs to one query: change the query and it falls back to the first.
  const queryKey = `${q}|${filter}|${sort}|${creatorId ?? ''}`;
  const [pageState, setPageState] = useState({ key: queryKey, page: 1 });
  const page = pageState.key === queryKey ? pageState.page : 1;

  const params = new URLSearchParams({ filter, sort, offset: String((page - 1) * PAGE_SIZE) });
  if (q) params.set('q', q);
  if (creatorId) params.set('creatorId', creatorId);
  const { data, loading, error, reload } = useAnalytics<FanDirectoryData>(`/api/fans?${params}`, { keepPrevious: true });

  const goTo = (next: number) => {
    setPageState({ key: queryKey, page: next });
    top.current?.scrollIntoView({ block: 'start' });
  };

  const hasFilters = !!input || filter !== 'all';
  const clear = () => onChange({ q: '', filter: 'all' });

  let body;
  if (error && !loading) {
    body = <LoadError message={error} onRetry={() => reload(true)} />;
  } else if (!data) {
    body = (
      <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading fans">
        {Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-14 rounded-xl" />)}
      </div>
    );
  } else if (data.rows.length === 0) {
    body = hasFilters ? (
      <PageEmptyState
        icon={Users}
        title="No fans match"
        description="Your search or filter is hiding every fan."
        action={<Button variant="secondary" onPress={clear}>Clear filters</Button>}
      />
    ) : (
      <PageEmptyState icon={Users} title="No fans yet" description="Fans appear here once they buy from these creators or order a custom." />
    );
  } else {
    body = (
      <div aria-busy={loading} className={cn('flex flex-col gap-4 transition-opacity', loading && 'opacity-60')}>
        <PlainTable aria-label="Fans" className="[&_table]:min-w-2xl [&_td]:px-3 [&_th]:px-3">
          <thead className="table__header">
            <tr>
              <th scope="col" className="table__column">Fan</th>
              <th scope="col" className="table__column">Creators</th>
              <th scope="col" className="table__column text-right"><span className="inline-flex items-center gap-1.5">Lifetime spend <BasisTag basis="gross" /></span></th>
              <th scope="col" className="table__column text-right">Last purchase</th>
              <th scope="col" className="table__column text-right">Customs</th>
              <th scope="col" className="table__column text-right">Owed</th>
            </tr>
          </thead>
          <tbody className="table__body">
            {data.rows.map(row => <Row key={row.fanKey} row={row} onOpen={() => router.push(fanReportHref(row.fanKey))} />)}
          </tbody>
        </PlainTable>
        <p className="text-xs tabular-nums text-muted">
          {data.total > PAGE_SIZE
            ? `${(page - 1) * PAGE_SIZE + 1}–${(page - 1) * PAGE_SIZE + data.rows.length} of ${data.total.toLocaleString()} fans`
            : pluralise(data.total, 'fan')}
        </p>
        <Pages page={page} totalPages={Math.ceil(data.total / PAGE_SIZE)} onPageChange={goTo} />
      </div>
    );
  }

  return (
    <section ref={top} aria-label="All fans" className="flex scroll-mt-6 flex-col gap-4">
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-80 flex-1">
          <FilterBar
            searchLabel="Search fans by name, id, handle or profile link"
            placeholder="Name, id, handle or profile link"
            query={input}
            onQueryChange={next => onChange({ q: next })}
            filters={[{
              key: 'show',
              label: 'Show',
              single: true,
              facets: FILTERS.map(f => ({ ...f, count: data?.counts[f.value] ?? 0 })),
              selected: filter === 'all' ? [] : [filter],
              onChange: ([next]) => onChange({ filter: (next as FanDirectoryFilter | undefined) ?? 'all' }),
            }]}
            hasFilters={hasFilters}
            onClearAll={clear}
          />
        </div>
        <OptionSelect
          aria-label="Sort by"
          variant="primary"
          className="w-44"
          value={sort}
          options={SORTS}
          onChange={next => onChange({ sort: next as FanDirectorySort })}
        />
      </div>
      {body}
    </section>
  );
}

function Row({ row, onOpen }: { row: FanDirectoryRow; onOpen: () => void }) {
  const identity = row.fanId ?? (row.handle ? `@${row.handle}` : row.fanKey);
  return (
    // The link is the control; the row is a larger target for the mouse.
    <tr onClick={onOpen} className="table__row cursor-pointer">
      <td className="table__cell max-w-72">
        <Link
          href={fanReportHref(row.fanKey)}
          prefetch={false}
          onClick={e => e.stopPropagation()}
          className={cn(
            'block truncate rounded-sm underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-focus',
            row.name ? 'font-medium' : 'font-mono text-xs',
          )}
        >
          {row.name ?? identity}
        </Link>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
          {row.name ? <span className="font-mono">{identity}</span> : <span>No name yet</span>}
          {row.nameSource === 'manual' && <span>Named by hand</span>}
          {row.unmatched && <span className="text-warning">Handle only</span>}
          {/* "@x" alone reads as an OnlyFans handle; a fan from another platform says which. */}
          {row.platform !== 'onlyfans' && <AttrChip className="py-0">{FAN_PLATFORM_LABEL[row.platform]}</AttrChip>}
        </span>
      </td>
      <td className="table__cell max-w-32 xl:max-w-80">
        <span className="flex min-w-0 flex-wrap items-center gap-1">
          {row.creatorIds.slice(0, 3).map(id => <CreatorChip key={id} creatorId={id} size="xs" />)}
          {row.creatorIds.length > 3 && <span className="text-xs text-muted">+{row.creatorIds.length - 3}</span>}
        </span>
      </td>
      <td className="table__cell text-right tabular-nums">{row.fanId ? formatUsd(row.lifetimeSpend) : '—'}</td>
      <td className="table__cell whitespace-nowrap text-right text-muted">{row.lastPurchaseAt ? daysAgo(row.lastPurchaseAt) : '—'}</td>
      <td className="table__cell text-right tabular-nums">{row.customs || '—'}</td>
      <td className={cn('table__cell text-right tabular-nums', row.outstandingAmount > 0 ? 'text-danger-soft-foreground' : 'text-muted')}>
        {row.outstandingAmount > 0 ? formatUsd(row.outstandingAmount) : '—'}
      </td>
    </tr>
  );
}
