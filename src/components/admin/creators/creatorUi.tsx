import { Chip } from '@heroui/react';
import type { AdminCreator } from '@/hooks/useAdminCreators';

export type CreatorState = 'active' | 'inactive' | 'archived';

export const CREATOR_STATE_LABEL: Record<CreatorState, string> = {
  active: 'Active',
  inactive: 'Inactive',
  archived: 'Archived',
};

export function creatorState(creator: AdminCreator): CreatorState {
  if (creator.isArchived) return 'archived';
  return creator.isActive ? 'active' : 'inactive';
}

export function CreatorStatus({ creator }: { creator: AdminCreator }) {
  const state = creatorState(creator);
  return <Chip size="sm" variant="soft" color={state === 'active' ? 'success' : 'default'}>{CREATOR_STATE_LABEL[state]}</Chip>;
}

/** Not connected is a warning: until it changes, they cannot get in. */
export function TelegramStatus({ creator }: { creator: AdminCreator }) {
  if (creator.isAiCreator) return <Chip size="sm">AI creator</Chip>;
  return creator.telegram
    ? <Chip size="sm" variant="soft" color="success">{creator.telegram.username ? `@${creator.telegram.username}` : 'Connected'}</Chip>
    : <Chip size="sm" variant="soft" color="warning">Not connected</Chip>;
}
