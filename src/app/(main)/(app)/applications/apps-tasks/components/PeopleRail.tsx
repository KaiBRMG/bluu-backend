'use client';

import { ListBox, type Selection } from '@heroui/react';
import { UserAvatar } from '@/components/people/UserAvatar';

export interface PersonLoad {
  uid: string;
  name: string;
  photoURL: string | null;
  open: number;
  overdue: number;
}

const EVERYONE = '__everyone';

/**
 * Who is carrying what: every person with open work, how much, and how much of it
 * is late. Picking one narrows the list to them (and pre-fills Assign task);
 * picking them again goes back to everyone.
 */
export function PeopleRail({
  people,
  total,
  selected,
  onSelect,
}: {
  people: PersonLoad[];
  total: number;
  selected: string | null;
  onSelect: (uid: string | null) => void;
}) {
  const onSelectionChange = (keys: Selection) => {
    const key = keys === 'all' ? null : (Array.from(keys)[0] as string | undefined) ?? null;
    onSelect(!key || key === EVERYONE || key === selected ? null : key);
  };

  return (
    <ListBox
      aria-label="Filter by person"
      selectionMode="single"
      selectedKeys={new Set([selected ?? EVERYONE])}
      onSelectionChange={onSelectionChange}
      className="p-0"
    >
      <ListBox.Item id={EVERYONE} textValue="Everyone">
        <span className="flex-1 text-sm font-medium">Everyone</span>
        <span className="text-xs tabular-nums text-muted">{total}</span>
      </ListBox.Item>
      {people.map(p => {
        const name = p.name || 'Deleted user';
        return (
          <ListBox.Item key={p.uid} id={p.uid} textValue={name}>
            <UserAvatar name={name} photoURL={p.photoURL} className="size-6 text-[10px]" />
            <span className="min-w-0 flex-1 truncate text-sm">{name}</span>
            {p.overdue > 0 && (
              <span className="shrink-0 text-xs font-medium tabular-nums text-danger-soft-foreground">{p.overdue} late</span>
            )}
            <span className="shrink-0 text-xs tabular-nums text-muted">
              {p.open}<span className="sr-only"> open</span>
            </span>
          </ListBox.Item>
        );
      })}
    </ListBox>
  );
}
