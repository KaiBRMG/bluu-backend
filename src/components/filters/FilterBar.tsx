'use client';

import { useRef, type Key } from 'react';
import { Button, SearchField, Tag, TagGroup } from '@heroui/react';
import { FacetMenu, type Facet } from './FacetMenu';
import { useSlashFocus } from '@/hooks/useSlashFocus';

export interface FilterGroup {
  /** The address's parameter name. */
  key: string;
  label: string;
  facets: Facet[];
  selected: string[];
  single?: boolean;
  onChange: (values: string[]) => void;
}

/**
 * An Index page's filter bar (REDESIGN.md §4.4): search, then one menu per facet, in one row above the index; active filters
 * sit underneath as removable tags. `/` focuses search.
 */
export function FilterBar({
  searchLabel,
  placeholder,
  query,
  onQueryChange,
  filters,
  hasFilters,
  onClearAll,
}: {
  /** Says what the search matches. */
  searchLabel: string;
  placeholder: string;
  query: string;
  onQueryChange: (q: string) => void;
  filters: FilterGroup[];
  hasFilters: boolean;
  onClearAll: () => void;
}) {
  const searchRef = useRef<HTMLInputElement>(null);
  useSlashFocus(searchRef);

  const tags = filters.flatMap((f) =>
    f.selected.map((value) => ({
      id: `${f.key}:${value}`,
      label: f.facets.find((x) => x.value === value)?.label ?? value,
    })),
  );

  const remove = (keys: Set<Key>) => {
    const ids = new Set(Array.from(keys, String));
    for (const f of filters) {
      const next = f.selected.filter((v) => !ids.has(`${f.key}:${v}`));
      if (next.length !== f.selected.length) f.onChange(next);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <SearchField
          value={query}
          onChange={onQueryChange}
          aria-label={searchLabel}
          className="min-w-56 flex-1"
        >
          <SearchField.Group>
            <SearchField.SearchIcon />
            <SearchField.Input ref={searchRef} placeholder={placeholder} />
            <SearchField.ClearButton />
          </SearchField.Group>
        </SearchField>
        {filters.map(
          (f) =>
            f.facets.length > 0 && (
              <FacetMenu
                key={f.key}
                label={f.label}
                facets={f.facets}
                selected={f.selected}
                single={f.single}
                onChange={f.onChange}
              />
            ),
        )}
      </div>

      {hasFilters && (
        <div className="flex flex-wrap items-center gap-2">
          {tags.length > 0 && (
            <TagGroup aria-label="Active filters" size="sm" onRemove={remove}>
              <TagGroup.List>
                {tags.map((t) => (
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
