'use client';

import { useMemo } from 'react';
import { PersonPicker } from '@/components/people/PersonPicker';
import { OptionSelect } from '@/components/smm/shared/OptionSelect';
import { useBasicUsers } from '@/hooks/useBasicUsers';
import type { AnalyticsScope } from '@/hooks/useAnalyticsData';

const SCOPES: Array<{ value: AnalyticsScope; label: string }> = [
  { value: 'company', label: 'Company-wide' },
  { value: 'group', label: 'Group' },
  { value: 'user', label: 'Individual' },
];

/** Who the figures are about: everyone, one group or one person. */
export function AnalyticsFilterBar({ scope, onScopeChange, userId, onUserChange, groupId, onGroupChange }: {
  scope: AnalyticsScope;
  onScopeChange: (scope: AnalyticsScope) => void;
  userId: string | null;
  onUserChange: (uid: string | null) => void;
  groupId: string | null;
  onGroupChange: (groupId: string) => void;
}) {
  const { users, groups, loading } = useBasicUsers();

  // Archived users are excluded everywhere they can be picked.
  const people = useMemo(
    () => users
      .filter(u => !u.isArchived)
      .sort((a, b) => (a.displayName || '').localeCompare(b.displayName || '', undefined, { sensitivity: 'base' })),
    [users],
  );

  return (
    <>
      <OptionSelect
        aria-label="Scope"
        variant="primary"
        className="w-40"
        value={scope}
        options={SCOPES}
        onChange={next => onScopeChange(next as AnalyticsScope)}
      />
      {scope === 'user' && (
        <PersonPicker
          label="Employee"
          className="w-56"
          people={people}
          selectionMode="single"
          value={userId}
          onChange={onUserChange}
          summary={people.find(u => u.uid === userId)?.displayName ?? (loading ? 'Loading…' : 'Choose an employee')}
        />
      )}
      {scope === 'group' && (
        <OptionSelect
          aria-label="Group"
          variant="primary"
          className="w-44"
          value={groupId ?? ''}
          options={groups.map(g => ({ value: g.id, label: g.name ?? g.id }))}
          onChange={onGroupChange}
          placeholder={loading ? 'Loading…' : 'Choose a group'}
          isDisabled={loading}
        />
      )}
    </>
  );
}
