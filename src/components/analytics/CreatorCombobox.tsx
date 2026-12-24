'use client';

import { useMemo } from 'react';
import { CreatorAvatar } from '@/components/creators/CreatorChip';
import { TokenPicker, type TokenPickerProps } from '@/components/pickers/TokenPicker';
import { useCreatorMap, useCreators } from '@/hooks/useCreators';
import { cn } from '@/lib/utils';

const ALL = '__all__';

const face = (id: string, name: string) => <CreatorAvatar creatorId={id} name={name} className="size-6 text-[10px]" />;

type Field = Pick<TokenPickerProps, 'showLabel' | 'isRequired' | 'isInvalid' | 'isDisabled' | 'variant'>;

/**
 * Pick one creator (or sub-account) from the shared roster, by name.
 * `allowedIds` narrows the list (OnlyFans-mapped creators
 * for the dispute dialog, the agent's roster for Fan Analytics); `null` means
 * the whole roster, and `creators` replaces it with the page's own list.
 * `allLabel` makes "no creator" a choice.
 */
export function CreatorCombobox({
  value,
  onChange,
  creators: ownCreators,
  allowedIds = null,
  allLabel,
  placeholder = 'Pick a creator',
  className,
  label = 'Creator',
  includeArchivedIds,
  ...field
}: Field & {
  value: string | null;
  onChange: (creatorId: string | null) => void;
  creators?: { creatorID: string; stageName: string }[];
  allowedIds?: string[] | null;
  allLabel?: string;
  placeholder?: string;
  className?: string;
  label?: string;
  /**
   * Archived creators to offer anyway — the sale pickers keep an archived
   * creator until its archive month is finalised, so its sales stay
   * disputable (`useOpenArchivedCreators`). Still narrowed by `allowedIds`.
   */
  includeArchivedIds?: string[];
}) {
  const creators = useCreators();
  const creatorMap = useCreatorMap();
  const options = useMemo(() => {
    if (ownCreators) return ownCreators;
    const allowed = allowedIds ? new Set(allowedIds) : null;
    const archived = (includeArchivedIds ?? [])
      .map(id => creatorMap.get(id))
      .filter((c): c is NonNullable<typeof c> => !!c && c.isArchived === true && !c.isSubAccount);
    return [...creators.filter(c => !c.isArchived), ...archived]
      .filter(c => !allowed || allowed.has(c.creatorID))
      .sort((a, b) => a.stageName.localeCompare(b.stageName));
  }, [ownCreators, creators, creatorMap, allowedIds, includeArchivedIds]);

  return (
    <TokenPicker
      searchPlaceholder="Search creators…"
      emptyText="No creators found."
      {...field}
      label={label}
      mode="one"
      placeholder={allLabel ?? placeholder}
      // With `allLabel`, taking the creator away means all of them.
      isClearable={!!allLabel}
      className={cn('w-52', className)}
      options={[
        ...(allLabel && value ? [{ id: ALL, label: allLabel }] : []),
        ...options.map(c => ({ id: c.creatorID, label: c.stageName, icon: face(c.creatorID, c.stageName) })),
      ]}
      resolve={id => {
        const name = creatorMap.get(id)?.stageName ?? id;
        return { id, label: name, icon: face(id, name) };
      }}
      value={value ? [value] : []}
      onChange={([next]) => onChange(!next || next === ALL ? null : next)}
    />
  );
}
