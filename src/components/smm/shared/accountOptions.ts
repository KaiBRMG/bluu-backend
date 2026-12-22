import type { SmmUser } from '@/hooks/useSmmUsers';

/** The select value standing for `assigned: null`. */
export const UNASSIGNED = '__unassigned__';

export const STATUS_OPTIONS = [{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }];

export function assigneeOptions(users: SmmUser[]) {
  return [{ value: UNASSIGNED, label: 'Unassigned' }, ...users.map(u => ({ value: u.uid, label: u.displayName }))];
}
