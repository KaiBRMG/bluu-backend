'use client';

import { AvatarGroup } from '@heroui/react';
import { Plus, User } from 'lucide-react';
import { UserAvatar } from '@/components/people/UserAvatar';

export interface StackPerson {
  uid: string;
  displayName: string;
  photoURL?: string | null;
}

/**
 * Overlapping avatars with a `+N` for the rest, as in the component reference.
 *
 * `total` covers people who are counted but not in `people`, such as an access
 * grant whose account was deleted. The stack reads as one image that names
 * everyone, and the same names show on hover.
 *
 * `canAdd` puts a small plus on the last circle, for a stack that opens a picker.
 * With nobody in it, that circle is a blank person.
 * Leave it off where the stack is only read.
 */
export function UserAvatarStack({
  people,
  total = people.length,
  max = 5,
  canAdd = false,
}: {
  people: StackPerson[];
  total?: number;
  max?: number;
  canAdd?: boolean;
}) {
  const shown = people.slice(0, max);
  const hidden = total - shown.length;
  const unnamed = total - people.length;
  const names = [
    ...people.map(person => person.displayName || 'Unnamed'),
    ...(unnamed > 0 ? [`${unnamed} unknown`] : []),
  ].join(', ');

  const stack = total === 0 ? (
    <span
      role="img"
      aria-label="No individuals"
      title="Add individuals"
      className="flex size-8 items-center justify-center rounded-full bg-default text-muted"
    >
      <User aria-hidden className="size-4" />
    </span>
  ) : (
    <AvatarGroup size="sm" role="img" aria-label={names} title={names}>
      {shown.map(person => (
        <UserAvatar key={person.uid} name={person.displayName} photoURL={person.photoURL} />
      ))}
      {hidden > 0 && <AvatarGroup.Count className="tabular-nums">+{hidden}</AvatarGroup.Count>}
    </AvatarGroup>
  );
  if (!canAdd) return stack;

  return (
    <span className="relative inline-flex">
      {stack}
      <span
        aria-hidden
        className="pointer-events-none absolute -right-0.5 -bottom-0.5 flex size-3.5 items-center justify-center rounded-full bg-accent text-accent-foreground ring-2 ring-surface"
      >
        <Plus className="size-2.5" strokeWidth={3} />
      </span>
    </span>
  );
}
