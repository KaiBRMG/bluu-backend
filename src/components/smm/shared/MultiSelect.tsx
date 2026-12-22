'use client';

import { Label, ListBox, Select } from '@heroui/react';

/** Several choices from a short, fixed list — the account 'type' field. */
export function MultiSelect({ label, 'aria-label': ariaLabel, options, value, onChange, placeholder = 'Select...', variant = 'secondary' }: {
  label?: string;
  'aria-label'?: string;
  options: readonly string[];
  value: string[];
  onChange: (value: string[]) => void;
  placeholder?: string;
  variant?: 'primary' | 'secondary';
}) {
  return (
    <Select
      fullWidth
      aria-label={ariaLabel}
      variant={variant}
      selectionMode="multiple"
      value={value}
      onChange={next => onChange(next.map(String))}
      placeholder={placeholder}
    >
      {label && <Label>{label}</Label>}
      <Select.Trigger>
        <Select.Value className="truncate">
          {({ isPlaceholder, defaultChildren }) => (isPlaceholder ? defaultChildren : value.join(', '))}
        </Select.Value>
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover>
        <ListBox selectionMode="multiple">
          {options.map(option => (
            <ListBox.Item key={option} id={option} textValue={option}>
              {option}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}
