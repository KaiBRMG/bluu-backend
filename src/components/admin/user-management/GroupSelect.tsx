'use client';

import type { ReactNode } from 'react';
import { Autocomplete, EmptyState, ListBox, SearchField, useFilter, type Key } from '@heroui/react';
import type { AdminGroup } from '@/hooks/useAdminUsers';

type Props = {
  /** Names the field for assistive tech; nothing is drawn. */
  label: string;
  groups: AdminGroup[];
  /** What the closed field reads. */
  summary: ReactNode;
  className?: string;
  isDisabled?: boolean;
} & (
  | { selectionMode: 'multiple'; value: string[]; onChange: (ids: string[]) => void }
  | { selectionMode: 'single'; onChange: (id: string) => void }
);

/**
 * Pick user groups by name, with each group's head count. `multiple` is a
 * person's membership; `single` is an action on a selection of people, so it
 * never holds a value.
 */
export function GroupSelect({ label, groups, summary, className, isDisabled, ...select }: Props) {
  const { contains } = useFilter({ sensitivity: 'base' });

  return (
    <Autocomplete
      aria-label={label}
      className={className}
      isDisabled={isDisabled}
      selectionMode={select.selectionMode}
      value={select.selectionMode === 'multiple' ? select.value : null}
      onChange={(value: Key | Key[] | null) => {
        if (select.selectionMode === 'multiple') select.onChange((value ?? []) as string[]);
        else if (value !== null) select.onChange(value as string);
      }}
    >
      <Autocomplete.Trigger>
        <span className="min-w-0 flex-1 truncate text-left text-sm">{summary}</span>
        <Autocomplete.Indicator />
      </Autocomplete.Trigger>
      <Autocomplete.Popover className="min-w-64">
        <Autocomplete.Filter filter={contains}>
          <SearchField autoFocus aria-label="Search groups" name="search" variant="secondary">
            <SearchField.Group>
              <SearchField.SearchIcon />
              <SearchField.Input placeholder="Search groups…" />
              <SearchField.ClearButton />
            </SearchField.Group>
          </SearchField>
          <ListBox className="max-h-72 overflow-y-auto" renderEmptyState={() => <EmptyState>No groups found.</EmptyState>}>
            {groups.map(group => (
              <ListBox.Item key={group.id} id={group.id} textValue={group.name}>
                <span className="min-w-0 flex-1 truncate">{group.name}</span>
                <span className="text-xs tabular-nums text-muted">{group.members?.length ?? 0}</span>
                <ListBox.ItemIndicator />
              </ListBox.Item>
            ))}
          </ListBox>
        </Autocomplete.Filter>
      </Autocomplete.Popover>
    </Autocomplete>
  );
}
