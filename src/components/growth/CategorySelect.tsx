'use client';

import { Plus } from 'lucide-react';
import { Label, ListBox, Select, Separator } from '@heroui/react';
import { categoriesFor, type CategoryDef, type GrowthCategory } from '@/lib/growth/category';
import type { GrowthPlatform } from '@/lib/growth/platform';
import { useGrowthCategories } from './categoryContext';
import { CategoryMark } from './growthUi';

const NO_CATEGORY = 'none';
const NEW_CATEGORY = '__new__';

/**
 * The one category picker: this platform's groupings, then "New category".
 * Shared by the Accounts table, the account drawer and "Add account" so they
 * cannot offer different lists.
 */
export function CategorySelect({
  platform, value, onChange, isDisabled, label, 'aria-label': ariaLabel, onRequestCreate, className,
}: {
  platform: GrowthPlatform;
  value: GrowthCategory | null;
  onChange: (next: GrowthCategory | null) => void;
  isDisabled?: boolean;
  label?: string;
  'aria-label'?: string;
  /** For a picker already inside a dialog, which shows the form as its own step. */
  onRequestCreate?: (onCreated: (category: CategoryDef) => void) => void;
  className?: string;
}) {
  const { categories, requestCreate } = useGrowthCategories();

  const pick = (key: string) => {
    if (key !== NEW_CATEGORY) {
      const next = key === NO_CATEGORY ? null : key;
      if (next !== value) onChange(next);
      return;
    }
    // One made only for the other platform cannot hold this account, so the
    // value is left alone rather than sent to be refused.
    const onCreated = (category: CategoryDef) => {
      if (category.platforms.includes(platform)) onChange(category.name);
    };
    if (onRequestCreate) onRequestCreate(onCreated);
    else requestCreate(platform, onCreated);
  };

  return (
    <Select
      fullWidth
      variant="secondary"
      aria-label={ariaLabel}
      value={value ?? NO_CATEGORY}
      onChange={(next) => { if (next !== null) pick(String(next)); }}
      isDisabled={isDisabled}
      className={className}
    >
      {label && <Label>{label}</Label>}
      <Select.Trigger>
        <Select.Value>
          <span className="flex min-w-0 items-center gap-2">
            <CategoryMark category={value} />
            <span className="truncate">{value ?? 'Unfiled'}</span>
          </span>
        </Select.Value>
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover>
        <ListBox>
          <ListBox.Item id={NO_CATEGORY} textValue="Unfiled">
            <CategoryMark category={null} />
            Unfiled
            <ListBox.ItemIndicator />
          </ListBox.Item>
          {categoriesFor(categories, platform).map((c) => (
            <ListBox.Item key={c.name} id={c.name} textValue={c.name}>
              <CategoryMark category={c.name} />
              {c.name}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
          <Separator />
          <ListBox.Item id={NEW_CATEGORY} textValue="New category">
            <Plus className="size-4 text-muted" aria-hidden />
            New category
          </ListBox.Item>
        </ListBox>
      </Select.Popover>
    </Select>
  );
}
