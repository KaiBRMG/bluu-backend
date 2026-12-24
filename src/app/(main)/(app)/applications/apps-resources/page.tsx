'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CircleAlert, Library, Plus, SearchX } from 'lucide-react';
import { Button, Skeleton } from '@heroui/react';
import { PageActions } from '@/components/frame/PageTitleContext';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { useResources } from '@/hooks/useResources';
import { usePinnedResources } from '@/hooks/usePinnedResources';
import { useBasicUsers, type BasicUser } from '@/hooks/useBasicUsers';
import { getReadableGroups } from '@/lib/resourceAccess';
import { readUrlParams, writeUrlParams } from '@/lib/urlParams';
import { GROUP_DISPLAY_NAMES } from '@/types/firestore';
import { ResourceFilterBar, type Facet, type StatusFilter } from './components/ResourceFilterBar';
import { ResourceIndex } from './components/ResourceIndex';
import { ResourceFormDialog } from './components/ResourceFormDialog';
import type { PickerPerson } from '@/components/people/PersonPicker';
import type { TokenOption } from '@/components/pickers/TokenPicker';
import type { ResourceDocument } from '@/types/resource';

const nameOf = (u: BasicUser) =>
  u.displayName || `${u.firstName} ${u.lastName}`.trim() || u.workEmail;

/** Rows rendered per lazy-load step. */
const PAGE_SIZE = 24;

interface FilterState {
  q: string;
  types: string[];
  groups: string[];
  status: StatusFilter;
}

/**
 * Does this resource survive the given filters? Facet counts call it with one
 * facet omitted, which is what makes the counts in the rail honest — the number
 * beside "Guide" is how many rows you would get *if you clicked it*, not how
 * many exist in the collection overall.
 */
function matches(
  doc: ResourceDocument,
  f: FilterState,
  groupLabel: (id: string) => string,
  statusEnforced: boolean,
): boolean {
  if (statusEnforced && f.status !== 'all' && doc.status !== f.status) return false;
  if (f.types.length > 0 && !doc.types.some(t => f.types.includes(t))) return false;
  if (f.groups.length > 0 && !doc.groups.some(g => f.groups.includes(g))) return false;
  if (!f.q) return true;
  const haystack = [
    doc.name,
    doc.url ?? '',
    ...doc.groups,
    ...doc.groups.map(groupLabel),
    ...doc.types,
  ].join(' ').toLowerCase();
  return haystack.includes(f.q);
}

// One collator for every comparison — `localeCompare` with options builds a new
// one per call. Same locale and options, so the same order.
const byName = new Intl.Collator(undefined, { sensitivity: 'base' });

/** Pinned first, then A–Z. See `ResourceIndex` for why this ordering. */
function compareForIndex(a: ResourceDocument, b: ResourceDocument, pinnedSet: Set<string>) {
  const ap = pinnedSet.has(a.id) ? 0 : 1;
  const bp = pinnedSet.has(b.id) ? 0 : 1;
  if (ap !== bp) return ap - bp;
  return byName.compare(a.name || 'Untitled', b.name || 'Untitled');
}

function IndexSkeleton() {
  return (
    <div className="flex flex-col gap-1" role="status" aria-busy="true">
      <span className="sr-only">Loading resources</span>
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 py-2 pl-2.5">
          <Skeleton className="size-5 shrink-0 rounded-md" />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Skeleton className="h-3.5 w-[38%] rounded-md" />
            <Skeleton className="h-2.5 w-[24%] rounded-md" />
          </div>
          <Skeleton className="h-5 w-16 rounded-full" />
        </div>
      ))}
    </div>
  );
}

/**
 * Resources — one page for reading and for managing.
 *
 * There is no separate admin surface: what the viewer may do is decided by the
 * access matrix in `lib/resourceAccess.ts` and expressed here by gating the
 * "New" button, the Status facet and the per-row options menu. The server
 * enforces the same matrix, so nothing here is load-bearing for security.
 *
 * The Index pattern (REDESIGN.md §4.4): a filter bar — search and one menu
 * per facet, each item carrying its count — above the A–Z resource index.
 * See `ResourceFilterBar` and `ResourceIndex`.
 */
export default function ResourcesPage() {
  const {
    documents, types, loading, error, refresh,
    canManage, writableGroups, canEdit, actor,
    createResource, updateResource, deleteResource,
  } = useResources();
  const { pinned, isPinned, togglePin } = usePinnedResources();
  // Only managers open the form dialog, and only it needs the user/group lists.
  const { users, groups } = useBasicUsers(canManage);

  // Search and filters live in the URL (REDESIGN.md §4.7), so a reload, Back
  // or a shared link returns the same view (`lib/urlParams.ts`).
  const [query, setQuery] = useState(() => readUrlParams().get('q') ?? '');
  // Empty = every type / group. Non-empty = an explicit selection.
  const [activeTypes, setActiveTypes] = useState<string[]>(() => readUrlParams().getAll('type'));
  const [activeGroups, setActiveGroups] = useState<string[]>(() => readUrlParams().getAll('group'));
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(() => {
    const s = readUrlParams().get('status');
    return s === 'Active' || s === 'Unlisted' ? s : 'all';
  });

  useEffect(() => {
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    for (const t of activeTypes) params.append('type', t);
    for (const g of activeGroups) params.append('group', g);
    if (statusFilter !== 'all') params.set('status', statusFilter);
    writeUrlParams(params);
  }, [query, activeTypes, activeGroups, statusFilter]);
  // Lazy load: render this many rows, growing as the user scrolls to the bottom.
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<ResourceDocument | null>(null);

  const docs = useMemo(() => documents ?? [], [documents]);

  const groupLabel = useMemo(() => {
    // useBasicUsers is skipped for readers, so fall back to the static names.
    const map = new Map(groups.map(g => [g.id, g.name || g.id]));
    return (id: string) => map.get(id) ?? GROUP_DISPLAY_NAMES[id] ?? id;
  }, [groups]);

  /** Only the groups the viewer may tag a resource with. */
  const groupOptions: TokenOption[] = useMemo(
    () => writableGroups.map(g => ({ id: g, label: groupLabel(g) })),
    [writableGroups, groupLabel]
  );

  const typeOptions: TokenOption[] = useMemo(
    () => (types ?? []).map(t => ({ id: t, label: t })),
    [types]
  );

  // Archived people are never offered as a new grant (rule 6)…
  const userOptions: PickerPerson[] = useMemo(
    () => users
      .filter(u => !u.isArchived)
      .map(u => ({ uid: u.uid, displayName: nameOf(u), workEmail: u.workEmail, photoURL: u.photoURL }))
      .sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [users]
  );
  // …but a grant someone already holds still shows their name, not a uid.
  const userLabel = useMemo(() => {
    const map = new Map(users.map(u => [u.uid, u.isArchived ? `${nameOf(u)} (archived)` : nameOf(u)]));
    return (uid: string) => map.get(uid) ?? uid;
  }, [users]);

  /**
   * The group facet is only worth showing to someone who reads more than one
   * group's resources — a CA user sees CA resources and nothing else.
   */
  const readableGroupIds = useMemo(() => {
    if (actor.isAdmin) {
      // Admins read everything, so drive the facet off what is actually there.
      const present = new Set<string>();
      for (const d of docs) for (const g of d.groups) present.add(g);
      return Array.from(present).sort();
    }
    return Array.from(getReadableGroups(actor)).sort();
  }, [actor, docs]);

  const filters: FilterState = useMemo(
    () => ({
      q: query.trim().toLowerCase(),
      types: activeTypes,
      groups: activeGroups,
      status: statusFilter,
    }),
    [query, activeTypes, activeGroups, statusFilter]
  );

  const filtered = useMemo(
    () => docs.filter(d => matches(d, filters, groupLabel, canManage)),
    [docs, filters, groupLabel, canManage]
  );

  // Facet counts: each facet counts against every filter *except itself*, so a
  // count is a promise about what clicking it will produce.
  const typeFacets: Facet[] = useMemo(() => {
    const pool = docs.filter(d => matches(d, { ...filters, types: [] }, groupLabel, canManage));
    const counts = new Map<string, number>();
    for (const d of pool) for (const t of d.types) counts.set(t, (counts.get(t) ?? 0) + 1);
    return (types ?? [])
      .map(t => ({ value: t, label: t, count: counts.get(t) ?? 0 }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  }, [docs, types, filters, groupLabel, canManage]);

  const groupFacets: Facet[] = useMemo(() => {
    const pool = docs.filter(d => matches(d, { ...filters, groups: [] }, groupLabel, canManage));
    const counts = new Map<string, number>();
    for (const d of pool) for (const g of d.groups) counts.set(g, (counts.get(g) ?? 0) + 1);
    return readableGroupIds.map(g => ({
      value: g,
      label: groupLabel(g),
      count: counts.get(g) ?? 0,
    }));
  }, [docs, readableGroupIds, filters, groupLabel, canManage]);

  const statusFacets: Facet[] = useMemo(() => {
    if (!canManage) return [];
    const pool = docs.filter(d => matches(d, { ...filters, status: 'all' }, groupLabel, true));
    const active = pool.filter(d => d.status === 'Active').length;
    return [
      { value: 'all', label: 'All statuses', count: pool.length },
      { value: 'Active', label: 'Active', count: active },
      { value: 'Unlisted', label: 'Unlisted', count: pool.length - active },
    ];
  }, [docs, filters, groupLabel, canManage]);

  const pinnedSet = useMemo(() => new Set(pinned), [pinned]);
  // Pins can outlive their resource (deleted, or no longer shared with you), so
  // count only the ones that are still here.
  const pinnedCount = useMemo(() => docs.filter(d => pinnedSet.has(d.id)).length, [docs, pinnedSet]);
  const sorted = useMemo(
    () => [...filtered].sort((a, b) => compareForIndex(a, b, pinnedSet)),
    [filtered, pinnedSet]
  );

  const visible = useMemo(() => sorted.slice(0, visibleCount), [sorted, visibleCount]);
  const hasMore = visibleCount < sorted.length;

  // Any filter change restarts the lazy-load window at the first page.
  const resetPaging = () => setVisibleCount(PAGE_SIZE);

  const setTypes = (values: string[]) => { setActiveTypes(values); resetPaging(); };
  const setGroups = (values: string[]) => { setActiveGroups(values); resetPaging(); };

  const clearAll = () => {
    setQuery('');
    setActiveTypes([]);
    setActiveGroups([]);
    setStatusFilter('all');
    resetPaging();
  };

  // Grow the window when the sentinel at the bottom of the list scrolls into
  // view. A callback ref (re)attaches the observer as the sentinel mounts.
  const observerRef = useRef<IntersectionObserver | null>(null);
  const sentinelRef = useCallback((node: HTMLDivElement | null) => {
    observerRef.current?.disconnect();
    if (!node) return;
    observerRef.current = new IntersectionObserver(entries => {
      if (entries[0]?.isIntersecting) setVisibleCount(c => c + PAGE_SIZE);
    }, { rootMargin: '400px' });
    observerRef.current.observe(node);
  }, []);

  return (
    <>
      {canManage && (
        <PageActions>
          <Button variant="primary" size="sm" onPress={() => setCreateOpen(true)}>
            <Plus className="size-4" /> New resource
          </Button>
        </PageActions>
      )}

      <div className="flex max-w-5xl flex-col gap-6">
        <p className="text-sm text-muted">
          {canManage
            ? 'Documents shared with your team. Resources you manage can be edited here.'
            : 'Internal documents shared with your team.'}
        </p>

        <ResourceFilterBar
          query={query}
          onQueryChange={q => { setQuery(q); resetPaging(); }}
          typeFacets={typeFacets}
          activeTypes={activeTypes}
          onTypesChange={setTypes}
          groupFacets={groupFacets}
          activeGroups={activeGroups}
          onGroupsChange={setGroups}
          statusFacets={statusFacets}
          status={statusFilter}
          onStatusChange={v => { setStatusFilter(v); resetPaging(); }}
          resultCount={loading ? null : sorted.length}
          onClearAll={clearAll}
        />

        {loading ? (
          <IndexSkeleton />
        ) : error ? (
          <PageEmptyState
            tone="danger"
            icon={CircleAlert}
            title="Couldn't load resources"
            description="Check your connection and try again."
            action={<Button variant="secondary" onPress={refresh}>Retry</Button>}
          />
        ) : docs.length === 0 ? (
          <PageEmptyState
            icon={Library}
            title="No resources yet"
            description={canManage
              ? 'Documents you share with your team will appear here.'
              : 'Nothing has been shared with your group yet. Documents shared with you will appear here.'}
            action={canManage
              ? <Button variant="primary" onPress={() => setCreateOpen(true)}><Plus className="size-4" /> New resource</Button>
              : undefined}
          />
        ) : sorted.length === 0 ? (
          <PageEmptyState
            icon={SearchX}
            title="Nothing matches these filters"
            description={`Filters are hiding all ${docs.length} resources.`}
            action={<Button variant="secondary" onPress={clearAll}>Clear filters</Button>}
          />
        ) : (
          <div className="flex flex-col">
            <ResourceIndex
              resources={visible}
              grouped={filters.q.length === 0}
              groupLabel={groupLabel}
              canManage={canManage}
              canEdit={canEdit}
              isPinned={isPinned}
              onTogglePin={togglePin}
              onEdit={setEditing}
              onDelete={deleteResource}
            />

            {/* Lazy-load sentinel. The next page is already in memory, so it
                arrives in the same frame — no spinner. */}
            {/* Keyed by the window size so every step observes afresh: if the
                sentinel is still inside the margin after a step, a reused node
                would never report another intersection and loading would stop. */}
            {hasMore && <div key={visibleCount} ref={sentinelRef} className="h-px" aria-hidden />}

            <p className="pt-3 text-xs tabular-nums text-muted">
              {hasMore
                ? `Showing ${visible.length} of ${sorted.length}`
                : `${sorted.length} ${sorted.length === 1 ? 'resource' : 'resources'}`}
              {pinnedCount > 0 && ` · ${pinnedCount} pinned`}
            </p>
          </div>
        )}
      </div>

      {canManage && (
        <>
          <ResourceFormDialog
            open={createOpen}
            onOpenChange={setCreateOpen}
            mode="create"
            groupOptions={groupOptions}
            groupsRequired={!actor.isAdmin}
            typeOptions={typeOptions}
            userOptions={userOptions}
            userLabel={userLabel}
            onSubmit={createResource}
          />

          <ResourceFormDialog
            open={!!editing}
            onOpenChange={o => !o && setEditing(null)}
            mode="edit"
            resource={editing ?? undefined}
            groupOptions={groupOptions}
            groupsRequired={!actor.isAdmin}
            typeOptions={typeOptions}
            userOptions={userOptions}
            userLabel={userLabel}
            onSubmit={payload => updateResource(editing!.id, payload)}
          />
        </>
      )}
    </>
  );
}
