'use client';

import { useMemo } from 'react';
import { Autocomplete, EmptyState, ListBox, SearchField, useFilter } from '@heroui/react';
import { CreatorChip } from '@/components/creators/CreatorChip';
import { useCreatorMap, useCreators } from '@/hooks/useCreators';
import { cn } from '@/lib/utils';

const ALL = '__all__';

/**
 * Pick one creator (or sub-account) from the shared roster, by name.
 * `allowedIds` narrows the list (OnlyFans-mapped creators
 * for the dispute dialog, the agent's roster for Fan Analytics); `null` means
 * the whole roster. `allLabel` adds a "none selected" first item.
 */
export function CreatorCombobox({
  value,
  onChange,
  allowedIds = null,
  allLabel,
  placeholder = 'Pick a creator',
  className,
  ariaLabel = 'Creator',
  includeArchivedIds,
}: {
  value: string | null;
  onChange: (creatorId: string | null) => void;
  allowedIds?: string[] | null;
  allLabel?: string;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
  /**
   * Archived creators to offer anyway — the sale pickers keep an archived
   * creator until its archive month is finalised, so its sales stay
   * disputable (`useOpenArchivedCreators`). Still narrowed by `allowedIds`.
   */
  includeArchivedIds?: string[];
}) {
  const creators = useCreators();
  const creatorMap = useCreatorMap();
  const { contains } = useFilter({ sensitivity: 'base' });
  const options = useMemo(() => {
    const allowed = allowedIds ? new Set(allowedIds) : null;
    const archived = (includeArchivedIds ?? [])
      .map(id => creatorMap.get(id))
      .filter((c): c is NonNullable<typeof c> => !!c && c.isArchived === true && !c.isSubAccount);
    return [...creators.filter(c => !c.isArchived), ...archived]
      .filter(c => !allowed || allowed.has(c.creatorID))
      .sort((a, b) => a.stageName.localeCompare(b.stageName));
  }, [creators, creatorMap, allowedIds, includeArchivedIds]);

  return (
    <Autocomplete
      aria-label={ariaLabel}
      className={cn('w-52', className)}
      selectionMode="single"
      value={value ?? (allLabel ? ALL : null)}
      onChange={next => { if (next !== null) onChange(next === ALL ? null : String(next)); }}
    >
      <Autocomplete.Trigger>
        <span className="min-w-0 flex-1 truncate text-left text-sm">
          {value ? <CreatorChip creatorId={value} size="xs" /> : <span className="text-muted">{allLabel ?? placeholder}</span>}
        </span>
        <Autocomplete.Indicator />
      </Autocomplete.Trigger>
      <Autocomplete.Popover className="min-w-60">
        <Autocomplete.Filter filter={contains}>
          <SearchField autoFocus aria-label="Search creators" name="search" variant="secondary">
            <SearchField.Group>
              <SearchField.SearchIcon />
              <SearchField.Input placeholder="Search creators…" />
              <SearchField.ClearButton />
            </SearchField.Group>
          </SearchField>
          <ListBox className="max-h-72 overflow-y-auto" renderEmptyState={() => <EmptyState>No creators found.</EmptyState>}>
            {[
              ...(allLabel ? [<ListBox.Item key={ALL} id={ALL} textValue={allLabel}>{allLabel}<ListBox.ItemIndicator /></ListBox.Item>] : []),
              ...options.map(c => (
                <ListBox.Item key={c.creatorID} id={c.creatorID} textValue={c.stageName}>
                  <CreatorChip creatorId={c.creatorID} size="xs" />
                  <ListBox.ItemIndicator />
                </ListBox.Item>
              )),
            ]}
          </ListBox>
        </Autocomplete.Filter>
      </Autocomplete.Popover>
    </Autocomplete>
  );
}
