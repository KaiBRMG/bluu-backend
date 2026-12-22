'use client';

import { Avatar } from '@heroui/react';
import { cn } from '@/lib/utils';
import { getAvatarColor, getInitials } from '@/lib/utils/avatar';

/**
 * A person's avatar on HeroUI — the shared one (CLAUDE.md rule 7).
 *
 * The fallback is seeded from `displayName`: `getAvatarColor` hashes the
 * string, so any other seed would paint the same person differently on
 * different screens. Creators have their own, `CreatorAvatar`.
 *
 * `className` sizes the root (`size-24`); a text size passed there reaches the
 * initials, because the fallback inherits the root's font size rather than
 * HeroUI's per-size default.
 */
export function UserAvatar({
  name,
  photoURL,
  size = 'sm',
  className,
}: {
  name: string;
  photoURL?: string | null;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const seed = name || 'User';
  return (
    <Avatar size={size} className={className}>
      {photoURL ? <Avatar.Image src={photoURL} alt={name} /> : null}
      <Avatar.Fallback
        className={cn(className && 'text-[length:inherit]')}
        style={{ background: getAvatarColor(seed), color: '#fff' }}
      >
        {getInitials(name)}
      </Avatar.Fallback>
    </Avatar>
  );
}
