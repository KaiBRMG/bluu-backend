'use client';

import type { ReactNode } from 'react';
import { Autocomplete, EmptyState, ListBox, SearchField, useFilter, type Key } from '@heroui/react';

export interface PickerPerson {
  uid: string;
  displayName: string;
  workEmail: string;
}

type Props = {
  /** Names the field for assistive tech; nothing is drawn. */
  label: string;
  people: PickerPerson[];
  /** What the closed field reads. */
  summary: ReactNode;
  className?: string;
} & (
  | { selectionMode: 'multiple'; value: string[]; onChange: (uids: string[]) => void }
  | { selectionMode: 'single'; value: string | null; onChange: (uid: string | null) => void }
);

/**
 * Pick people by name or email. With `multiple` the list stays open, so several
 * can be ticked in one pass; with `single` it closes and can be cleared.
 */
export function PersonPicker({ label, people, summary, className, ...select }: Props) {
  const { contains } = useFilter({ sensitivity: 'base' });

  return (
    <Autocomplete
      aria-label={label}
      className={className}
      selectionMode={select.selectionMode}
      value={select.value}
      onChange={(value: Key | Key[] | null) => {
        if (select.selectionMode === 'multiple') select.onChange((value ?? []) as string[]);
        else select.onChange(value as string | null);
      }}
    >
      <Autocomplete.Trigger>
        <span className="min-w-0 flex-1 truncate text-left text-sm">{summary}</span>
        {select.selectionMode === 'single' && <Autocomplete.ClearButton />}
        <Autocomplete.Indicator />
      </Autocomplete.Trigger>
      <Autocomplete.Popover className="min-w-72">
        <Autocomplete.Filter filter={contains}>
          <SearchField autoFocus aria-label="Search people" name="search" variant="secondary">
            <SearchField.Group>
              <SearchField.SearchIcon />
              <SearchField.Input placeholder="Search people…" />
              <SearchField.ClearButton />
            </SearchField.Group>
          </SearchField>
          <ListBox className="max-h-72 overflow-y-auto" renderEmptyState={() => <EmptyState>No people found.</EmptyState>}>
            {people.map(person => (
              <ListBox.Item key={person.uid} id={person.uid} textValue={`${person.displayName} ${person.workEmail}`}>
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{person.displayName}</span>
                  <span className="truncate text-xs text-muted">{person.workEmail}</span>
                </span>
                <ListBox.ItemIndicator />
              </ListBox.Item>
            ))}
          </ListBox>
        </Autocomplete.Filter>
      </Autocomplete.Popover>
    </Autocomplete>
  );
}
