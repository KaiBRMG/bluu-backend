'use client';

import { TokenPicker, type TokenPickerProps } from '@/components/pickers/TokenPicker';
import type { AdminGroup } from '@/hooks/useAdminUsers';

type Props = Omit<TokenPickerProps, 'options' | 'value' | 'onChange' | 'mode'> & {
  groups: AdminGroup[];
} & (
    | { selectionMode: 'multiple'; value: string[]; onChange: (ids: string[]) => void }
    | { selectionMode: 'single'; onChange: (id: string) => void }
  );

/**
 * Pick user groups by name, with each group's head count. `multiple` is a
 * person's membership; `single` is an action on a selection of people, so it
 * never holds a value.
 */
export function GroupSelect({ groups, selectionMode, ...props }: Props) {
  const isMany = selectionMode === 'multiple';
  // Only a membership holds a value; `Props` ties each `onChange` to its mode.
  const { value = [], onChange, ...field } = props as { value?: string[]; onChange: (next: string | string[]) => void; label: string };

  return (
    <TokenPicker
      searchPlaceholder="Search groups…"
      emptyText="No groups found."
      {...field}
      mode={isMany ? 'many' : 'one'}
      options={groups.map(group => ({ id: group.id, label: group.name, meta: group.members?.length ?? 0 }))}
      value={value}
      onChange={ids => onChange(isMany ? ids : ids[0])}
    />
  );
}
