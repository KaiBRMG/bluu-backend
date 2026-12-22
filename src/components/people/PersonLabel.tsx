'use client';

import { DeletedUser } from '@/components/DeletedUser';
import { UserAvatar } from '@/components/people/UserAvatar';
import { cn } from '@/lib/utils';

/**
 * Avatar and name in one line, safe inside a button or a table cell.
 * `'No One'` is an unassigned record; an empty name is a user whose document
 * is gone.
 */
export function PersonLabel({ name, photoURL, className }: {
  name: string;
  photoURL?: string | null;
  className?: string;
}) {
  if (name === 'No One') return <span className="text-sm text-muted">No One</span>;
  if (!name) return <span className="text-sm"><DeletedUser /></span>;
  return (
    <span className={cn('flex min-w-0 items-center gap-1.5', className)}>
      <UserAvatar name={name} photoURL={photoURL} className="size-6 shrink-0 text-[10px]" />
      <span className="truncate text-sm">{name}</span>
    </span>
  );
}
