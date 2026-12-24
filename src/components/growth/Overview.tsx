'use client';

import { useDeferredValue, useMemo, useRef } from 'react';
import { Plus, TrendingUp } from 'lucide-react';
import { Button, SearchField, Skeleton, Tag, TagGroup } from '@heroui/react';
import { LoadError } from '@/components/states/LoadError';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { useSlashFocus } from '@/hooks/useSlashFocus';
import type { CategoryDef } from '@/lib/growth/category';
import {
  MAX_CONSECUTIVE_FAILURES, deltaFor, isReadHalted, type DayMap, type GrowthDelta,
} from '@/lib/growth/metrics';
import { GROWTH_PLATFORMS, PLATFORM_LABEL } from '@/lib/growth/platform';
import type { GrowthAccount } from '@/types/firestore';
import { AccountCard } from './AccountCard';
import { CategoryMark, PlatformIcon } from './growthUi';
import { KeyFigures } from './KeyFigures';
import { SignalsStrip } from './SignalsStrip';
import { UnreadableAccounts } from './UnreadableAccounts';

const GRID = 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))] gap-3';

/** `all`, `stopped`, `platform:twitter`, `category:BONUS`: the address's `filter`. */
export const ALL = 'all';

function matchesFilter(account: GrowthAccount, filter: string): boolean {
  if (filter === ALL) return true;
  if (filter === 'stopped') return isReadHalted(account);
  return filter === `platform:${account.platform}` || filter === `category:${account.category}`;
}

/**
 * The handle anywhere, or the platform's own id from its start: a renamed
 * account keeps its id, and nobody remembers the middle of one.
 */
function matchesQuery(account: GrowthAccount, query: string): boolean {
  const q = query.trim().toLowerCase().replace(/^@/, '');
  return !q || account.handle.toLowerCase().includes(q) || !!account.platformAccountId?.startsWith(q);
}

/**
 * The tracked accounts over one period: figures, signals, then a card each.
 * Accounts someone stopped are not here; the Accounts tab has them all.
 */
export function Overview({
  roster, seriesById, categories, loading, error, onRetry, from, period,
  filter: chosenFilter, onFilterChange, query, onQueryChange, threshold, onThresholdChange,
  isPinned, onTogglePin, onOpen, onAdd,
}: {
  /** Active accounts only. */
  roster: GrowthAccount[];
  seriesById: ReadonlyMap<string, DayMap>;
  categories: readonly CategoryDef[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  /** First day of the period, or `null` for all time. */
  from: string | null;
  /** "over 30 days" */
  period: string;
  filter: string;
  onFilterChange: (next: string) => void;
  query: string;
  onQueryChange: (next: string) => void;
  threshold: number;
  onThresholdChange: (next: number) => void;
  isPinned: (id: string) => boolean;
  onTogglePin: (account: GrowthAccount) => void;
  onOpen: (account: GrowthAccount) => void;
  onAdd: () => void;
}) {
  const searchRef = useRef<HTMLInputElement>(null);
  useSlashFocus(searchRef);

  const stopped = useMemo(() => roster.filter(isReadHalted), [roster]);
  const deltas = useMemo(
    () => new Map<string, GrowthDelta>(roster.map((a) => [a.id, deltaFor(seriesById.get(a.id) ?? {}, from)])),
    [roster, seriesById, from],
  );
  // The whole roster, whatever the filters say. Only growth counts (a collapse is a
  // different alarm), and a change that cannot be measured is left out, not zero.
  const growing = useMemo(
    () => roster
      .flatMap((account) => {
        const percent = deltas.get(account.id)?.percent ?? null;
        return percent !== null && percent >= threshold ? [{ account, percent }] : [];
      })
      .sort((a, b) => b.percent - a.percent),
    [roster, deltas, threshold],
  );

  /** Only filters that would find something. */
  const filters = useMemo(() => {
    const count = (key: string) => roster.filter((a) => matchesFilter(a, key)).length;
    return [
      { key: ALL, label: 'All', icon: null },
      ...GROWTH_PLATFORMS.map((p) => ({ key: `platform:${p}`, label: PLATFORM_LABEL[p], icon: <PlatformIcon platform={p} className="size-3" /> })),
      ...categories.map((c) => ({ key: `category:${c.name}`, label: c.name, icon: <CategoryMark category={c.name} /> })),
      { key: 'stopped', label: 'Stopped', icon: null },
    ].map((f) => ({ ...f, count: count(f.key) })).filter((f) => f.key === ALL || f.count > 0);
  }, [roster, categories]);

  // A filter goes when the last account leaves it, so the chosen one may be gone.
  const filter = filters.some((f) => f.key === chosenFilter) ? chosenFilter : ALL;

  const visible = useMemo(
    () => roster.filter((a) => matchesFilter(a, filter) && matchesQuery(a, query)),
    [roster, filter, query],
  );

  // The band follows the slider; the cards settle after it, or every step of a
  // drag would redraw every sparkline.
  const cardThreshold = useDeferredValue(threshold);

  if (loading && roster.length === 0) return <OverviewSkeleton />;
  if (error && roster.length === 0) return <LoadError message={error} onRetry={onRetry} />;
  if (roster.length === 0) {
    return (
      <PageEmptyState
        icon={TrendingUp}
        title="No accounts are tracked"
        description="Add a Facebook page or X account and its follower count is recorded from tonight."
        action={<Button onPress={onAdd}><Plus className="size-4" aria-hidden />Add account</Button>}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {error && <LoadError message={error} onRetry={onRetry} />}

      <KeyFigures roster={roster} deltas={deltas} period={period} />

      <SignalsStrip
        growing={growing}
        period={period}
        threshold={threshold}
        onThresholdChange={onThresholdChange}
        onOpen={onOpen}
      />

      <UnreadableAccounts accounts={stopped} onOpen={onOpen} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <TagGroup
          aria-label="Filter accounts"
          size="lg"
          selectionMode="single"
          disallowEmptySelection
          selectedKeys={[filter]}
          onSelectionChange={(keys) => {
            const [next] = keys === 'all' ? [ALL] : keys;
            if (next !== undefined) onFilterChange(String(next));
          }}
        >
          <TagGroup.List>
            {filters.map((f) => (
              <Tag key={f.key} id={f.key} textValue={`${f.label}, ${f.count}`}>
                {f.icon}
                {f.label}
                <span className="tabular-nums text-muted">{f.count}</span>
              </Tag>
            ))}
          </TagGroup.List>
        </TagGroup>
        <SearchField value={query} onChange={onQueryChange} aria-label="Search accounts by handle or account id" className="w-64">
          <SearchField.Group>
            <SearchField.SearchIcon />
            <SearchField.Input ref={searchRef} placeholder="Search accounts" />
            <SearchField.ClearButton />
          </SearchField.Group>
        </SearchField>
      </div>

      {filter === 'stopped' && (
        <p className="max-w-[70ch] text-sm text-muted">
          These failed {MAX_CONSECUTIVE_FAILURES} reads in a row, so the nightly read skips them. Open one and use
          Refresh now to try it again, or remove it.
        </p>
      )}

      {visible.length === 0 ? (
        <PageEmptyState
          title="No accounts match"
          description="Your search and filter are hiding every account."
          action={(
            <Button variant="secondary" onPress={() => { onFilterChange(ALL); onQueryChange(''); }}>
              Clear filters
            </Button>
          )}
        />
      ) : (
        <div className={GRID}>
          {visible.map((account) => {
            const delta = deltas.get(account.id)!;
            return (
              <AccountCard
                key={account.id}
                account={account}
                days={seriesById.get(account.id) ?? {}}
                from={from}
                delta={delta}
                spikePercent={delta.percent !== null && delta.percent >= cardThreshold ? delta.percent : null}
                period={period}
                pinned={isPinned(account.id)}
                onOpen={onOpen}
                onTogglePin={onTogglePin}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

function OverviewSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading accounts">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28 rounded-3xl" />)}
      </div>
      <Skeleton className="h-28 rounded-3xl" />
      <Skeleton className="h-10 w-96 max-w-full rounded-xl" />
      <div className={GRID}>
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <Skeleton key={i} className="h-40 rounded-3xl" />)}
      </div>
    </div>
  );
}
