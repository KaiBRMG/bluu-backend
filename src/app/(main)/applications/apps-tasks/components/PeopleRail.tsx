'use client';

import { UserAvatarLabel } from '@/components/UserAvatarLabel';
import { FacetButton } from '@/components/facets/Facet';
import { cn } from '@/lib/utils';

export interface PersonLoad {
  uid: string;
  name: string;
  photoURL: string | null;
  open: number;
  overdue: number;
}

/**
 * Who is carrying what: every person with open work, how much, and how much of it
 * is late. Picking one narrows the board to them (and pre-fills Assign task);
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
  return (
    <nav aria-label="Filter by person" className="flex flex-col gap-px">
      <FacetButton label="Everyone" count={total} active={selected === null} onClick={() => onSelect(null)} />
      {people.map(p => {
        const active = p.uid === selected;
        return (
          <button
            key={p.uid}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(active ? null : p.uid)}
            className={cn(
              'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors',
              'focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50',
              active ? 'bg-action-blue/15 font-semibold text-white' : 'font-medium text-zinc-400 hover:bg-white/[0.055] hover:text-zinc-100'
            )}
          >
            <UserAvatarLabel name={p.name} photoURL={p.photoURL} className="flex-1 [&>span:last-child]:text-sm" />
            {p.overdue > 0 && (
              <span className="shrink-0 text-xs font-medium tabular-nums text-red-400">{p.overdue} late</span>
            )}
            <span className="shrink-0 text-xs tabular-nums text-zinc-400">
              {p.open}<span className="sr-only"> open</span>
            </span>
          </button>
        );
      })}
    </nav>
  );
}
