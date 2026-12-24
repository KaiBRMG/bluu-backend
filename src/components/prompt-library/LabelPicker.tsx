'use client';

import { TokenPicker } from '@/components/pickers/TokenPicker';

const toOptions = (labels: string[]) => labels.map(label => ({ id: label, label }));

/** Pick the prompt's category, or coin a new one in the same control. */
export function CategoryPicker({
  options,
  value,
  onChange,
  onCreate,
  error,
}: {
  options: string[];
  value: string;
  onChange: (value: string) => void;
  onCreate: (value: string) => Promise<void> | void;
  error?: string;
}) {
  return (
    <TokenPicker
      label="Category"
      showLabel
      isRequired
      mode="one"
      isClearable={false}
      hint="Select one, or type to create it"
      placeholder="Choose or create a category"
      searchPlaceholder="Search or create…"
      emptyText="No categories yet. Type one to create it."
      options={toOptions(options)}
      value={value ? [value] : []}
      onChange={([next]) => onChange(next ?? '')}
      onCreate={label => void onCreate(label)}
      errorMessage={error}
    />
  );
}

/** Pick any number of tags, or coin new ones in the same control. */
export function TagPicker({
  options,
  value,
  onChange,
  onCreate,
}: {
  options: string[];
  value: string[];
  onChange: (value: string[]) => void;
  onCreate: (value: string) => Promise<void> | void;
}) {
  return (
    <TokenPicker
      label="Tags"
      showLabel
      hint="Select as many as you like, or type to create one"
      placeholder="Choose or create tags"
      searchPlaceholder="Search or create…"
      emptyText="No tags yet. Type one to create it."
      description="Optional."
      options={toOptions(options)}
      value={value}
      onChange={onChange}
      onCreate={label => void onCreate(label)}
    />
  );
}
