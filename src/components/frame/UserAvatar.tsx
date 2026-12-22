'use client';

import { Avatar } from '@heroui/react';
import { getAvatarColor, getInitials } from '@/lib/utils/avatar';

/**
 * A person's avatar on HeroUI (CLAUDE.md rule 7). The fallback is seeded from
 * `displayName` — `getAvatarColor` hashes the string, so any other seed would
 * paint the same person differently on different screens. Promoted to the
 * shared Avatar in Phase 2; until then the frame is its only user.
 */
export function UserAvatar({
  name,
  photoURL,
  size = 'sm',
}: {
  name: string;
  photoURL?: string | null;
  size?: 'sm' | 'md';
}) {
  const seed = name || 'User';
  return (
    <Avatar size={size}>
      {photoURL ? <Avatar.Image src={photoURL} alt={name} /> : null}
      <Avatar.Fallback style={{ background: getAvatarColor(seed), color: '#fff' }}>
        {getInitials(name)}
      </Avatar.Fallback>
    </Avatar>
  );
}
