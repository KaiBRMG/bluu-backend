'use client';

import { useEffect, useRef, type Key } from 'react';
import { ChevronDown } from 'lucide-react';
import {
  Button, Chip, Dropdown, Kbd, Label, SearchField, Tag, TagGroup, type Selection,
} from '@heroui/react';

/** A filter value with the number of rows choosing it would produce. */
export interface Facet {
  value: string;
  label: string;
  count: number;
}

export type StatusFilter = 'all' | 'Active' | 'Unlisted';

/** Is focus somewhere typing goes? Then `/` is a character, not a shortcut. */
function isTypingTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
}

function toKeys(selection: Selection, all: Facet[]): string[] {
  return selection === 'all' ? all.map(f => f.value) : Array.from(selection, String);
}

/**
 * One facet as a menu button. Each item carries its count, computed against
 * every *other* active filter (see `page.tsx`), so the number beside a type is
 * how many rows choosing it produces — never a promise that lands on nothing.
 */
function FacetMenu({
  label,
  facets,
  selected,
  onChange,
}: {
  label: string;
  facets: Facet[];
  selected: string[];
  onChange: (values: string[]) => void;
}) {
  return (
    <Dropdown>
      <Button variant={selected.length > 0 ? 'secondary' : 'tertiary'} className="shrink-0 gap-1.5">
        {label}
        {selected.length > 0 && (
          <Chip size="sm" color="accent" variant="soft" className="tabular-nums">
            {selected.length}
          </Chip>
        )}
        <ChevronDown className="size-4 text-muted" aria-hidden />
      </Button>
      <Dropdown.Popover className="min-w-60" placement="bottom start">
        <Dropdown.Menu
          aria-label={`Filter by ${label.toLowerCase()}`}
          selectionMode="multiple"
          selectedKeys={new Set(selected)}
          onSelectionChange={keys => onChange(toKeys(keys, facets))}
          className="max-h-80 overflow-y-auto"
        >
          {facets.map(f => (
            <Dropdown.Item key={f.value} id={f.value} textValue={f.label}>
              <Dropdown.ItemIndicator />
              <Label className="truncate">{f.label}</Label>
              <span className="ml-auto pl-4 text-xs tabular-nums text-muted">{f.count}</span>
            </Dropdown.Item>
          ))}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}

/**
 * The Index pattern's filter bar (REDESIGN.md §4.4): search, then one menu per
 * facet, in one row above the results. `/` focuses search from anywhere on the
 * page. Active filters sit underneath as removable tags, so what is hiding
 * rows is always on screen.
 */
export function ResourceFilterBar({
  query,
  onQueryChange,
  typeFacets,
  activeTypes,
  onTypesChange,
  groupFacets,
  activeGroups,
  onGroupsChange,
  showStatus,
  statusFacets,
  status,
  onStatusChange,
  resultCount,
  anyFilter,
  onClearAll,
}: {
  query: string;
  onQueryChange: (q: string) => void;
  typeFacets: Facet[];
  activeTypes: string[];
  onTypesChange: (values: string[]) => void;
  /** Hidden when the viewer only ever reads one group — the facet would be a no-op. */
  groupFacets: Facet[];
  activeGroups: string[];
  onGroupsChange: (values: string[]) => void;
  /** Managers only: readers are never sent a non-Active resource. */
  showStatus: boolean;
  statusFacets: Facet[];
  status: StatusFilter;
  onStatusChange: (value: StatusFilter) => void;
  /** Null while loading, so the count does not flash 0. */
  resultCount: number | null;
  anyFilter: boolean;
  onClearAll: () => void;
}) {
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const typeLabel = (v: string) => typeFacets.find(f => f.value === v)?.label ?? v;
  const groupLabel = (v: string) => groupFacets.find(f => f.value === v)?.label ?? v;

  // One key space for the tags: `type:Guide`, `group:CA`, `status:Unlisted`.
  const activeTags = [
    ...activeTypes.map(v => ({ id: `type:${v}`, label: typeLabel(v) })),
    ...activeGroups.map(v => ({ id: `group:${v}`, label: groupLabel(v) })),
    ...(status !== 'all' ? [{ id: `status:${status}`, label: status }] : []),
  ];

  const removeTags = (keys: Set<Key>) => {
    const ids = new Set(Array.from(keys, String));
    if (activeTypes.some(v => ids.has(`type:${v}`))) onTypesChange(activeTypes.filter(v => !ids.has(`type:${v}`)));
    if (activeGroups.some(v => ids.has(`group:${v}`))) onGroupsChange(activeGroups.filter(v => !ids.has(`group:${v}`)));
    if (ids.has(`status:${status}`)) onStatusChange('all');
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <SearchField
          value={query}
          onChange={onQueryChange}
          aria-label="Search resources by name, link, group, or type"
          className="min-w-56 flex-1"
        >
          <SearchField.Group>
            <SearchField.SearchIcon />
            <SearchField.Input ref={searchRef} placeholder="Search resources" />
            <SearchField.ClearButton />
            {!query && (
              <Kbd className="mr-2 hidden sm:inline-flex" aria-hidden>
                <Kbd.Content>/</Kbd.Content>
              </Kbd>
            )}
          </SearchField.Group>
        </SearchField>

        {typeFacets.length > 0 && (
          <FacetMenu label="Type" facets={typeFacets} selected={activeTypes} onChange={onTypesChange} />
        )}
        {groupFacets.length > 1 && (
          <FacetMenu label="Shared with" facets={groupFacets} selected={activeGroups} onChange={onGroupsChange} />
        )}
        {showStatus && (
          <Dropdown>
            <Button variant={status !== 'all' ? 'secondary' : 'tertiary'} className="shrink-0 gap-1.5">
              {status === 'all' ? 'Status' : status}
              <ChevronDown className="size-4 text-muted" aria-hidden />
            </Button>
            <Dropdown.Popover className="min-w-56" placement="bottom start">
              <Dropdown.Menu
                aria-label="Filter by status"
                selectionMode="single"
                disallowEmptySelection
                selectedKeys={new Set([status])}
                onSelectionChange={keys => {
                  const next = keys === 'all' ? 'all' : (Array.from(keys)[0] as StatusFilter | undefined);
                  if (next) onStatusChange(next);
                }}
              >
                {statusFacets.map(f => (
                  <Dropdown.Item key={f.value} id={f.value} textValue={f.label}>
                    <Dropdown.ItemIndicator />
                    <Label>{f.label}</Label>
                    <span className="ml-auto pl-4 text-xs tabular-nums text-muted">{f.count}</span>
                  </Dropdown.Item>
                ))}
              </Dropdown.Menu>
            </Dropdown.Popover>
          </Dropdown>
        )}
      </div>

      {anyFilter && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
          {resultCount !== null && (
            <span className="tabular-nums" aria-live="polite">
              {resultCount} {resultCount === 1 ? 'match' : 'matches'}
            </span>
          )}
          {activeTags.length > 0 && (
            <TagGroup aria-label="Active filters" size="sm" onRemove={removeTags}>
              <TagGroup.List>
                {activeTags.map(t => (
                  <Tag key={t.id} id={t.id} textValue={t.label}>
                    {t.label}
                  </Tag>
                ))}
              </TagGroup.List>
            </TagGroup>
          )}
          <Button variant="ghost" size="sm" onPress={onClearAll}>
            Clear filters
          </Button>
        </div>
      )}
    </div>
  );
}
